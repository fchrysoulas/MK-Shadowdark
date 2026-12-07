import { ACTIVITY_KINDS, MODULE_ID, SUBMODULE,
  GROUP_SHEET_CHAT_FLAG_TRAVEL_PROMPT, GROUP_SHEET_SOCKET_ASSIGN_TRAVEL,
  GROUP_SHEET_SOCKET_FEATURE, GROUP_SHEET_SOCKET_PLAYER_TRAVEL_ROLL,
  GROUP_SHEET_SOCKET_PROMPT_TRAVEL, GROUP_SHEET_SOCKET_UPDATE_TRAVEL } from "./constants.js";
import { canUserControlActor, isGroupActor, resolveActorFromUuid } from "./actors.js";
import { getActivitiesForKind, getGroupData, setActivityMember } from "./activities.js";
import { getSettingValue } from "./group-settings.js";
import { handleTravelRollChatMessage } from "./rolls.js";
import { queueTravelMutation, travelPromptChatMessagesSeen } from "./state.js";
import { applyTravelPlayerRollResult, handleTravelPromptTransport } from "./travel-prompt.js";
import { getGameUserById, isPrimaryActiveGm } from "./users.js";
const registeredSockets = new WeakSet();
function isGroupSheetEnabled() { return getSettingValue("enableGroupActors", true) !== false; }

async function handleTravelAssignmentSocketRequest(data) {
  if (!isGroupSheetEnabled() || !isPrimaryActiveGm()) return;

  const activityKind = data?.activityKind;
  if (!ACTIVITY_KINDS.includes(activityKind) || typeof data?.assigned !== "boolean") return;
  const activityKey = data?.activityKey;
  const actorUuid = data?.actorUuid;
  const groupActorUuid = data?.groupActorUuid;
  const requestingUser = getGameUserById(data?.userId);

  if (!requestingUser || !activityKey || !actorUuid || !groupActorUuid) return;
  if (!getActivitiesForKind(activityKind).some(activity => activity.key === activityKey)) return;

  const groupActor = await resolveActorFromUuid(groupActorUuid);
  const memberActor = await resolveActorFromUuid(actorUuid);

  if (!isGroupActor(groupActor) || !memberActor) return;
  if (!canUserControlActor(memberActor, requestingUser)) return;

  return queueTravelMutation(groupActor.uuid, async () => {
    const currentUser = getGameUserById(data?.userId);
    if (!isGroupSheetEnabled() || !isPrimaryActiveGm() || !currentUser || !canUserControlActor(memberActor, currentUser)) return;
    const groupData = getGroupData(groupActor);
    if (!groupData.activeMembers.includes(actorUuid)) return;

    setActivityMember(groupData, activityKind, activityKey, actorUuid, Boolean(data.assigned));
    await groupActor.setFlag(MODULE_ID, "group", groupData);
  });
}

async function handleTravelPlayerRollSocketRequest(data) {
  if (!isGroupSheetEnabled() || !isPrimaryActiveGm()) return;

  const requestingUser = getGameUserById(data?.userId);
  const groupActor = await resolveActorFromUuid(data?.groupActorUuid);

  if (!requestingUser || !isGroupActor(groupActor)) return;
  return applyTravelPlayerRollResult(groupActor, data, requestingUser);
}

function registerGroupSheetSocket() {
  const socket = globalThis.game?.socket;
  if (!socket?.on) return false;
  if (registeredSockets.has(socket)) return true;
  socket.on(`module.${MODULE_ID}`, data => {
    if (!isGroupSheetEnabled()) return;
    if (data?.feature !== GROUP_SHEET_SOCKET_FEATURE) return;

    if (data.action === GROUP_SHEET_SOCKET_ASSIGN_TRAVEL) {
      handleTravelAssignmentSocketRequest(data).catch(error => {
        console.error(`${MODULE_ID} | ${SUBMODULE} | Travel assignment socket error`, error);
      });
    }

    if (data.action === GROUP_SHEET_SOCKET_PLAYER_TRAVEL_ROLL) {
      handleTravelPlayerRollSocketRequest(data).catch(error => {
        console.error(`${MODULE_ID} | ${SUBMODULE} | Travel player roll socket error`, error);
      });
    }

    if (data.action === GROUP_SHEET_SOCKET_PROMPT_TRAVEL) {
      handleTravelPromptTransport(data);
    }

    if (data.action === GROUP_SHEET_SOCKET_UPDATE_TRAVEL) {
      handleTravelPromptTransport({
        action: data.action,
        payload: data,
      });
    }
  });
  registeredSockets.add(socket);
  return true;
}

async function handleTravelPromptChatMessage(message) {
  try {
    if (!isGroupSheetEnabled()) return;
    handleTravelRollChatMessage(message);

    const data = message?.getFlag?.(MODULE_ID, GROUP_SHEET_CHAT_FLAG_TRAVEL_PROMPT);
    if (!data || (message.id && travelPromptChatMessagesSeen.has(message.id))) return;

    if (data.action === GROUP_SHEET_SOCKET_PLAYER_TRAVEL_ROLL) {
      if (!message.author?.id || message.author.id !== data.userId) return;
      // Socket and chat deliveries share a serialized assignment check. Only
      // a roll that passed that check belongs in the chat-message cache.
      const applied = await handleTravelPlayerRollSocketRequest(data);
      if (applied && message.id) travelPromptChatMessagesSeen.add(message.id);
      return;
    }

    if (data.action !== GROUP_SHEET_SOCKET_PROMPT_TRAVEL && data.action !== GROUP_SHEET_SOCKET_UPDATE_TRAVEL) return;
    if (!message.author?.isGM) return;
    if (message.id) travelPromptChatMessagesSeen.add(message.id);
    handleTravelPromptTransport(data);
  } catch (error) {
    console.error(`${MODULE_ID} | ${SUBMODULE} | Travel prompt chat flag error`, error);
  }
}


export { registerGroupSheetSocket, handleTravelAssignmentSocketRequest, handleTravelPromptChatMessage };
