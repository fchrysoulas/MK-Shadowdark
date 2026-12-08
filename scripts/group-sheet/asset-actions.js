import { GROUP_ACTOR_LINKS, BOAT_ASSIGNMENT_KINDS } from "./assets.js";
import { resolveActorFromUuid } from "./actors.js";
import { getGroupData } from "./activities.js";
import { boatLabel } from "../boat-sheet/constants.js";
import { getBoatPassengerCapacity, getBoatPassengerCount, normalizeBoatRole } from "../libs/boat-rules.js";
import { getBoardingPassengers } from "../boat-sheet/crew.js";

function boatAssignmentContext(element, groupData) {
  const boatUuid = element.closest("[data-group-actor-uuid]")?.dataset.groupActorUuid;
  const kind = element.closest("[data-boat-assignment-kind]")?.dataset.boatAssignmentKind;
  const uuid = element.closest("[data-boat-assignment-uuid]")?.dataset.boatAssignmentUuid;
  const boat = groupData.boatAssignments.find(entry => entry.actorUuid === boatUuid);
  const assignment = BOAT_ASSIGNMENT_KINDS.includes(kind)
    ? boat?.[kind].find(entry => entry.actorUuid === uuid)
    : null;
  return { boat, kind, assignment };
}

function canManageLinks(sheet) {
  if (sheet.isEditable && game.user?.isGM) return true;
  ui.notifications.warn("Only the GM can manage group warbands, boats and bastions.");
  return false;
}

async function hasPassengerCapacity(sheet, boat, previousSlots) {
  const used = getBoatPassengerCount(boat);
  if (used <= previousSlots) return true;
  const actor = await sheet._resolveLinkedActor(boat.actorUuid, "NPC");
  const capacity = getBoatPassengerCapacity(actor);
  if (actor?.type === "NPC" && used <= capacity) return true;
  ui.notifications.warn(boatLabel("passengerLimit", { count: capacity }));
  sheet.render(false);
  return false;
}

export async function addBoatAssignment(sheet, boatUuid, kind, actor) {
  if (!canManageLinks(sheet) || !BOAT_ASSIGNMENT_KINDS.includes(kind)) return false;
  const groupData = getGroupData(sheet.actor);
  const boat = groupData.boatAssignments.find(entry => entry.actorUuid === boatUuid);
  if (!boat) return false;
  if (!await sheet._resolveLinkedActor(boatUuid, "NPC")) return false;
  if (kind === "passengers") {
    if (!actor?.uuid || !["Player", "NPC"].includes(actor.type) || actor.uuid === boatUuid) return false;
    const people = await getBoardingPassengers(actor);
    const aboard = new Set(BOAT_ASSIGNMENT_KINDS.flatMap(key => boat[key].map(entry => entry.actorUuid)));
    const additions = people.filter(person => !aboard.has(person.uuid));
    if (!additions.length) return false;
    const vessel = await sheet._resolveLinkedActor(boatUuid, "NPC");
    const capacity = getBoatPassengerCapacity(vessel);
    if (getBoatPassengerCount(boat) + additions.length > capacity) {
      ui.notifications.warn(boatLabel("passengerLimit", { count: capacity }));
      return false;
    }
    boat.passengers.push(...additions.map(person => ({ actorUuid: person.uuid, quantity: 1 })));
    await sheet._saveGroupData(groupData);
    sheet.render(false);
    return true;
  }
  if (!actor?.uuid || actor.type !== "NPC" || actor.uuid === boatUuid || actor.id === sheet.actor.id) {
    ui.notifications.warn("Drop an NPC actor into this boat's Crew or Warbands section.");
    return false;
  }
  if (boat[kind].some(entry => entry.actorUuid === actor.uuid)) {
    ui.notifications.info(`${actor.name} is already assigned here. Change its quantity to add more.`);
    return false;
  }
  const previousSlots = getBoatPassengerCount(boat);
  boat[kind].push({ actorUuid: actor.uuid, quantity: 1 });
  boat.passengers = boat.passengers.filter(entry => entry.actorUuid !== actor.uuid);
  if (!await hasPassengerCapacity(sheet, boat, previousSlots)) return false;
  await sheet._saveGroupData(groupData);
  sheet.render(false);
  return true;
}

export async function changeBoat(sheet, element) {
  if (!canManageLinks(sheet)) return false;
  const groupData = getGroupData(sheet.actor);
  const { boat, kind, assignment } = boatAssignmentContext(element, groupData);
  if (!boat) return false;
  const field = element.dataset.boatField;
  if (field === "minimumCrew") {
    const minimum = Number(element.value);
    if (!Number.isSafeInteger(minimum) || minimum < 0) return false;
    const vessel = await sheet._resolveLinkedActor(boat.actorUuid, "NPC");
    if (!vessel?.update) return false;
    await vessel.update({ "flags.mk-shadowdark.boat.minimumCrew": minimum });
    sheet.render(false);
    return true;
  } else if (field === "role" && assignment) {
    assignment.role = normalizeBoatRole(element.value, kind === "crew" ? "crew" : "passengers");
  } else if (field === "captainName") {
    boat.captainName = String(element.value ?? "").trim();
  } else if (field === "quantity" && assignment && kind !== "passengers") {
    const quantity = Number(element.value);
    if (!Number.isFinite(quantity) || quantity < 1 || !Number.isInteger(quantity)) {
      sheet.render(false);
      return false;
    }
    const previousSlots = getBoatPassengerCount(boat);
    if (kind === "crew" && quantity > assignment.quantity && !await sheet._resolveLinkedActor(boat.actorUuid, "NPC")) return false;
    assignment.quantity = quantity;
    if (!await hasPassengerCapacity(sheet, boat, previousSlots)) return false;
  } else return false;
  await sheet._saveGroupData(groupData);
  sheet.render(false);
  return true;
}

export async function openBoatAssignment(sheet, element) {
  const { assignment, kind } = boatAssignmentContext(element, getGroupData(sheet.actor));
  if (!assignment) return;
  const actor = await sheet._resolveLinkedActor(assignment.actorUuid, kind === "passengers" ? ["Player", "NPC"] : "NPC");
  actor?.sheet?.render(true);
}

export async function removeBoatAssignment(sheet, element) {
  if (!canManageLinks(sheet)) return false;
  const groupData = getGroupData(sheet.actor);
  const { boat, kind, assignment } = boatAssignmentContext(element, groupData);
  if (!assignment) return false;
  boat[kind] = boat[kind].filter(entry => entry !== assignment);
  await sheet._saveGroupData(groupData);
  sheet.render(false);
  return true;
}

export async function addGroupActorLink(sheet, kind, actor) {
  if (!canManageLinks(sheet)) return false;
  if (!Object.hasOwn(GROUP_ACTOR_LINKS, kind)) return false;
  const definition = GROUP_ACTOR_LINKS[kind];
  const validType = Array.isArray(definition.type) ? definition.type.includes(actor?.type) : actor?.type === definition.type;
  if (!actor?.uuid || !validType || actor.id === sheet.actor.id) {
    ui.notifications.warn(`Drop ${definition.dropLabel} into this tab.`);
    return false;
  }

  const groupData = getGroupData(sheet.actor);
  if (groupData[kind].includes(actor.uuid)) {
    ui.notifications.info(`${actor.name} is already listed in this tab.`);
    return false;
  }
  groupData[kind].push(actor.uuid);
  await sheet._saveGroupData(groupData);
  sheet.render(false);
  return true;
}

export async function openGroupActor(sheet, element) {
  const row = element.closest("[data-group-actor-uuid]");
  const kind = row?.closest("[data-group-actor-kind]")?.dataset.groupActorKind;
  const uuid = row?.dataset.groupActorUuid;
  if (!Object.hasOwn(GROUP_ACTOR_LINKS, kind) || !getGroupData(sheet.actor)[kind].includes(uuid)) return;
  const actor = await resolveActorFromUuid(uuid);
  if (actor?.visible !== false) actor?.sheet?.render(true);
}

export async function removeGroupActor(sheet, element) {
  if (!canManageLinks(sheet)) return false;
  const row = element.closest("[data-group-actor-uuid]");
  const kind = row?.closest("[data-group-actor-kind]")?.dataset.groupActorKind;
  if (!Object.hasOwn(GROUP_ACTOR_LINKS, kind)) return false;
  const groupData = getGroupData(sheet.actor);
  groupData[kind] = groupData[kind].filter(uuid => uuid !== row.dataset.groupActorUuid);
  if (kind === "boats") {
    groupData.boatAssignments = groupData.boatAssignments.filter(entry => entry.actorUuid !== row.dataset.groupActorUuid);
  }
  await sheet._saveGroupData(groupData);
  sheet.render(false);
  return true;
}
