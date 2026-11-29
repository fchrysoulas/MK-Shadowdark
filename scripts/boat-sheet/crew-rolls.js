import { BOAT_ACTOR_TYPE, MODULE_ID } from "./constants.js";
import { countCrew, crewMinimum, getBoatCrew } from "./crew.js";
import { getBoatCrewSlots, normalizeBoatAssignments } from "../group-sheet/activities.js";

function shortCrewApplies(actorUuid) {
  if (!actorUuid) return false;
  const actors = globalThis.game?.actors;
  const rollingActor = globalThis.fromUuidSync?.(actorUuid);
  if (rollingActor?.type === BOAT_ACTOR_TYPE) {
    return countCrew(getBoatCrew(rollingActor)) < crewMinimum(rollingActor.system.crewCapacity);
  }
  for (const actor of actors?.values() ?? []) {
    if (actor.type === BOAT_ACTOR_TYPE) {
      const crew = getBoatCrew(actor);
      if (countCrew(crew) >= crewMinimum(actor.system.crewCapacity)) continue;
      if (actor.uuid === actorUuid || [...crew, ...getBoatCrew(actor, "passengers")].some(person => person.actorUuid === actorUuid)) return true;
    } else if (actor.getFlag?.(MODULE_ID, "isGroup")) {
      const group = actor.getFlag(MODULE_ID, "group");
      if (!Array.isArray(group?.boats)) continue;
      for (const boat of normalizeBoatAssignments(group.boatAssignments, group.boats)) {
        if (boat.actorUuid !== actorUuid && ![...boat.crew, ...boat.warbands, ...boat.passengers].some(person => person.actorUuid === actorUuid)) continue;
        const vessel = globalThis.fromUuidSync?.(boat.actorUuid);
        if (vessel?.type === "NPC" && getBoatCrewSlots(boat) < crewMinimum(vessel.system?.attributes?.hp?.max)) return true;
      }
    }
  }
  return false;
}

function crewRollAdvantage(config) {
  const roll = config?.mainRoll;
  if (!/^(?:1)?d20\b/i.test(roll?.base ?? roll?.formula ?? "") || !shortCrewApplies(config.actorUuid)) return null;
  return Number(roll.advantage) > 0 ? 0 : -1;
}

export function registerCrewRolls() {
  const prompted = new WeakSet();
  Hooks.on("renderRollDialogSD", (dialog, element) => {
    const value = crewRollAdvantage(dialog.config);
    if (value === null) return;
    const option = element.querySelector(`input[name="advantage"][value="${value}"]`);
    if (option) {
      option.checked = true;
      prompted.add(dialog.config);
    }
  });
  // Shift-click skips the dialog. Respect the player's chosen roll mode on prompted checks.
  for (const hook of ["SD-Stat-Check", "SD-Player-Attack", "SD-NPC-Attack", "SD-Player-Spell", "SD-NPC-Spell-Cast", "SD-Player-classAbility"]) {
    Hooks.on(hook, config => {
      if (prompted.delete(config)) return;
      const value = crewRollAdvantage(config);
      if (value !== null) config.mainRoll.advantage = value;
    });
  }
}
