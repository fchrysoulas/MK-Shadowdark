import { BOAT_ACTOR_TYPE, MODULE_ID, boatLabel } from "./constants.js";
import { getBoatCrew } from "./crew.js";
import { getBoatOperation } from "../libs/boat-rules.js";
import { normalizeBoatAssignments } from "../group-sheet/activities.js";

export function getVesselOperation(actor) {
  if (actor?.type === BOAT_ACTOR_TYPE) return getBoatOperation(actor, getBoatCrew(actor));
  if (actor?.type !== "NPC") return null;
  for (const group of globalThis.game?.actors?.values?.() ?? []) {
    if (!group.getFlag?.(MODULE_ID, "isGroup")) continue;
    const state = group.getFlag(MODULE_ID, "group");
    if (!Array.isArray(state?.boats)) continue;
    const assignment = normalizeBoatAssignments(state.boatAssignments, state.boats).find(boat => boat.actorUuid === actor.uuid);
    if (assignment) return getBoatOperation(actor, assignment.crew);
  }
  return null;
}

export function preventUndercrewedMovement(token, changes) {
  const moving = ["x", "y"].some(key => changes[key] !== undefined && changes[key] !== token[key]);
  if (!moving) return;
  const operation = getVesselOperation(token.actor);
  if (!operation || operation.canMove) return;
  globalThis.ui?.notifications?.warn?.(boatLabel("movementBlocked", { count: operation.minimumCrew }));
  return false;
}

export function registerBoatMovement() {
  globalThis.Hooks?.on?.("preUpdateToken", preventUndercrewedMovement);
}
