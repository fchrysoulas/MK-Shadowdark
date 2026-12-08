import {
  ACTIVITY_KIND_TRAVEL,
  GROUP_SHEET_SOCKET_ASSIGN_TRAVEL,
  GROUP_SHEET_SOCKET_FEATURE,
  GROUP_SHEET_SOCKET_PROMPT_TRAVEL,
  MODULE_ID,
  TRAVEL_PROMPT_ELEMENT_ID,
} from "./constants.js";
import { canUserControlActor, resolveActorFromUuid } from "./actors.js";
import {
  buildTravelPromptPayload,
  createEmptyTravelPromptResults,
  createTravelPromptId,
  getActivitiesForKind,
  getActivityKind,
  getActivityStore,
  getGroupData,
  getTravelAssignmentKeys,
  normalizeTravelPrompt,
  setActivityMember,
} from "./activities.js";
import { consumePartyFoodRations, getPartyFoodTotal } from "./inventory.js";
import {
  broadcastTravelPromptChat,
  clearTravelPromptTimer,
  removeTravelPromptElement,
  showTravelRollPrompt,
} from "./travel-prompt.js";
import { getRestMode, reportRest, restActor } from "../libs/resting.js";
import { getDialogFieldValue } from "./utils.js";
import { getPrimaryActiveGm } from "./users.js";

export async function assignActivity(sheet, activityKind, activityKey, memberActor) {
  const kind = getActivityKind(activityKind);
  const activity = getActivitiesForKind(kind).find(existing => existing.key === activityKey);
  if (!activity) return;

  const groupData = getGroupData(sheet.actor);

  if (!groupData.members.includes(memberActor.uuid)) {
    if (!game.user.isGM) {
      ui.notifications.warn("Only the GM can add members to a group.");
      return;
    }

    groupData.members.push(memberActor.uuid);
    groupData.activeMembers.push(memberActor.uuid);
  }

  setActivityMember(groupData, kind, activityKey, memberActor.uuid, true);

  await sheet._saveGroupData(groupData);
  sheet.render(false);
}

export async function requestActivityMember(sheet, activityKind, activityKey, actorUuid, assigned) {
  const kind = getActivityKind(activityKind);
  const activity = getActivitiesForKind(kind).find(existing => existing.key === activityKey);
  const memberActor = await resolveActorFromUuid(actorUuid);

  if (!activity || !memberActor) return false;

  if (!canUserControlActor(memberActor)) {
    ui.notifications.warn(`You can only assign characters you control.`);
    return false;
  }

  const groupData = getGroupData(sheet.actor);
  if (!groupData.members.includes(actorUuid)) {
    ui.notifications.warn(`${memberActor.name} is not in this group.`);
    return false;
  }

  if (!groupData.activeMembers.includes(actorUuid)) {
    ui.notifications.warn(`${memberActor.name} is on the roster. Add them to the active party first.`);
    return false;
  }

  if (game.user.isGM || sheet.actor.isOwner) {
    setActivityMember(groupData, kind, activityKey, actorUuid, assigned);
    await sheet._saveGroupData(groupData);
    sheet.render(false);
    return true;
  }

  if (!game.socket || !getPrimaryActiveGm()) {
    ui.notifications.warn("A GM must be connected for players to assign group tasks.");
    return false;
  }

  game.socket.emit(`module.${MODULE_ID}`, {
    feature: GROUP_SHEET_SOCKET_FEATURE,
    action: GROUP_SHEET_SOCKET_ASSIGN_TRAVEL,
    groupActorUuid: sheet.actor.uuid,
    activityKind: kind,
    activityKey,
    actorUuid,
    assigned: Boolean(assigned),
    userId: game.user.id,
  });

  return true;
}

export async function startTravelRolls(sheet) {
  if (!game.user.isGM) {
    ui.notifications.warn("Only the GM can prompt travelling.");
    return;
  }

  const groupData = getGroupData(sheet.actor);
  const assignmentKeys = getTravelAssignmentKeys(groupData);

  if (!assignmentKeys.length) {
    ui.notifications.warn("Add at least one character to the group first.");
    return;
  }

  const startedAt = Date.now();

  removeTravelPromptElement(document.getElementById(TRAVEL_PROMPT_ELEMENT_ID));

  groupData.travel.prompt = {
    id: createTravelPromptId(),
    active: true,
    startedAt,
    progressStartedAt: 0,
    completedKeys: [],
    failedSteps: [],
    resolvedSteps: [],
    results: createEmptyTravelPromptResults(),
  };

  await sheet._saveGroupData(groupData);

  const payload = await buildTravelPromptPayload(sheet.actor, groupData);
  await showTravelRollPrompt(payload);

  game.socket?.emit(`module.${MODULE_ID}`, {
    feature: GROUP_SHEET_SOCKET_FEATURE,
    action: GROUP_SHEET_SOCKET_PROMPT_TRAVEL,
    payload,
  });
  await broadcastTravelPromptChat(GROUP_SHEET_SOCKET_PROMPT_TRAVEL, payload);

  sheet.render(false);
}

export async function resetAssignments(sheet, kind) {
  const label = kind === ACTIVITY_KIND_TRAVEL ? "travel" : "camping";

  if (!game.user.isGM) {
    ui.notifications.warn(`Only the GM can reset ${label} assignments.`);
    return;
  }

  const groupData = getGroupData(sheet.actor);
  const activityStore = getActivityStore(groupData, kind);

  for (const key of Object.keys(activityStore)) {
    delete activityStore[key];
  }

  for (const activity of getActivitiesForKind(kind)) {
    activityStore[activity.key] = {
      actorUuids: [],
    };
  }

  if (kind === ACTIVITY_KIND_TRAVEL) {
    if (groupData.travel.prompt?.id) {
      clearTravelPromptTimer(sheet.actor.uuid, groupData.travel.prompt.id);
    }
    groupData.travel.prompt = normalizeTravelPrompt({});
  }

  await sheet._saveGroupData(groupData);
  sheet.render(false);
}

export async function restParty(sheet, button) {
  if (!game.user.isGM) {
    ui.notifications.warn("Only the GM can rest the active party.");
    return;
  }

  if (button?.disabled) return;

  const groupData = getGroupData(sheet.actor);
  const members = [];
  for (const actorUuid of groupData.activeMembers) {
    const actor = await resolveActorFromUuid(actorUuid);
    if (actor?.update && canUserControlActor(actor)) members.push(actor);
  }

  if (!members.length) {
    ui.notifications.warn("Add at least one active party member before resting.");
    return;
  }

  const availableRations = getPartyFoodTotal(members);
  const rationInput = await Dialog.wait({
    title: "Rest Active Party",
    content: `
      <form>
        <p>The active party has <strong>${availableRations}</strong> tracked ration${availableRations === 1 ? "" : "s"}.</p>
        <div class="form-group">
          <label>Total rations to consume</label>
          <input type="number" name="rations" value="${Math.min(members.length, availableRations)}" min="0" max="${availableRations}" step="1" required>
        </div>
        <p>Rations are deducted from active party members as evenly as their supplies allow.</p>
      </form>
    `,
    buttons: {
      rest: {
        icon: "<i class='fas fa-bed'></i>",
        label: "Consume Rations and Rest",
        callback: html => getDialogFieldValue(html, "[name='rations']"),
      },
      cancel: {
        icon: "<i class='fas fa-times'></i>",
        label: "Cancel",
        callback: () => null,
      },
    },
    default: "rest",
    close: () => null,
  });
  if (rationInput === null) return;

  const rationCount = Number(rationInput);
  if (!Number.isInteger(rationCount) || rationCount < 0 || rationCount > availableRations) {
    ui.notifications.warn(`Enter a whole number from 0 to ${availableRations}.`);
    return;
  }

  const mode = getRestMode();
  if (button) button.disabled = true;

  const restedNames = [];
  const failedNames = [];
  try {
    try {
      await consumePartyFoodRations(members, rationCount);
    } catch (error) {
      console.error(`${MODULE_ID} | Could not consume party rations.`, error);
      ui.notifications.error(`Could not consume rations. ${error?.message ?? ""}`.trim());
      return;
    }

    for (const actor of members) {
      try {
        const result = await restActor(actor, mode);
        if (!result) continue;

        await reportRest(actor, result);
        restedNames.push(actor.name);
      } catch (error) {
        console.error(`${MODULE_ID} | Could not rest ${actor.name}.`, error);
        failedNames.push(actor.name);
      }
    }
  } finally {
    if (button?.isConnected) button.disabled = false;
  }

  if (restedNames.length) {
    ui.notifications.info(
      `${restedNames.length} party member${restedNames.length === 1 ? "" : "s"} completed a ${mode} rest. `
      + `${rationCount} ration${rationCount === 1 ? "" : "s"} consumed.`
    );
  }
  if (failedNames.length) {
    ui.notifications.warn(`Could not rest: ${failedNames.join(", ")}.`);
  }

  sheet.render(false);
}
