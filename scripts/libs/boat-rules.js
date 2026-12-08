const MODULE_ID = "mk-shadowdark";
const DEFAULT_MINIMUM_CREW = 4;
const BOAT_ROLES = Object.freeze(["captain", "helmsman", "sailor", "navigator", "lookout", "marine", "passenger"]);

function wholeCount(value, fallback = 0) {
  const count = Number(value);
  return Number.isFinite(count) && count >= 0 ? Math.floor(count) : fallback;
}

function getBoatPassengerCapacity(actor) {
  return wholeCount(actor?.system?.attributes?.hp?.max);
}

function hasCrewProperty(actor) {
  // Older NPC vessels represent ship properties as NPC Features.
  return Array.from(actor?.items ?? []).some(item => ["Property", "NPC Feature"].includes(item.type)
    && /^crew(?:\s*\(\s*c\s*\))?\s*\.?$/i.test(String(item.name ?? "").trim()));
}

function getBoatMinimumCrew(actor) {
  const stored = actor?.type === `${MODULE_ID}.boat` ? actor.system?.minimumCrew
    : actor?.getFlag?.(MODULE_ID, "boat")?.minimumCrew ?? actor?.flags?.[MODULE_ID]?.boat?.minimumCrew;
  return stored == null ? DEFAULT_MINIMUM_CREW : wholeCount(stored, DEFAULT_MINIMUM_CREW);
}

function countTrainedCrew(entries) {
  return Array.from(entries ?? []).reduce((count, entry) => {
    if (entry.available === false) return count;
    if (entry.actorUuid && typeof globalThis.fromUuidSync === "function") {
      try { if (!globalThis.fromUuidSync(entry.actorUuid)) return count; }
      catch (_error) { return count; }
    }
    return count + Math.max(1, wholeCount(entry.quantity, 1));
  }, 0);
}

function getBoatOperation(actor, crew) {
  const requiresCrew = hasCrewProperty(actor);
  const minimumCrew = getBoatMinimumCrew(actor);
  const crewCount = countTrainedCrew(crew);
  const shortCrew = requiresCrew && crewCount < minimumCrew;
  return { requiresCrew, minimumCrew, crewCount, shortCrew, canMove: !shortCrew };
}

function getBoatPassengerCount(assignment) {
  return (assignment?.passengers?.length ?? 0)
    + Array.from(assignment?.warbands ?? []).reduce((count, entry) => count + Math.max(1, wholeCount(entry.quantity, 1)) * 20, 0);
}

function normalizeBoatRole(value, roster = "crew") {
  const raw = String(value ?? "").trim();
  const aliases = { pilot: "helmsman", "helmsman / pilot": "helmsman", "sailor / oarsman": "sailor", oarsman: "sailor", warrior: "marine", guard: "marine", "marine / guard": "marine" };
  const key = raw.toLowerCase();
  return Object.hasOwn(aliases, key) ? aliases[key] : BOAT_ROLES.includes(key) ? key : raw || (roster === "crew" ? "sailor" : "passenger");
}

function boatRoleChoices(value, roster = "crew") {
  const selected = normalizeBoatRole(value, roster);
  const roles = BOAT_ROLES.includes(selected) ? BOAT_ROLES : [...BOAT_ROLES, selected];
  return roles.map(key => ({ key, selected: key === selected,
    label: BOAT_ROLES.includes(key) ? globalThis.game?.i18n?.localize?.(`MK_SHADOWDARK.boat.roles.${key}`) ?? key : key }));
}

export { BOAT_ROLES, boatRoleChoices, countTrainedCrew, getBoatMinimumCrew, getBoatOperation, getBoatPassengerCapacity, getBoatPassengerCount, hasCrewProperty, normalizeBoatRole };
