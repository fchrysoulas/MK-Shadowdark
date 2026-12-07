import {
  WOUND_LOCATION_RULES,
  getWoundOutcome,
  migrateLegacyWoundData,
  normalizeCurrentWoundData
} from "./detailed-wounds-migration.js";

const INJURY_DATA_VERSION = 4;

function isActiveInjury(injury) {
  return Boolean(injury && ((injury.resultKey && injury.resultKey !== "scar") || injury.status !== "ok"));
}

function injuryOutcome(injury) {
  if (!(Number(injury?.severityRoll) > 0)) return null;
  const outcome = getWoundOutcome(injury.location, injury.severityRoll);
  return outcome && (!injury.resultKey || injury.resultKey === outcome.key) ? outcome : null;
}

function normalizeInjury(record, location, id) {
  if (!WOUND_LOCATION_RULES.some(entry => entry.key === location)) return null;
  const normalized = normalizeCurrentWoundData({ locations: { [location]: record } }).locations[location];
  if (!isActiveInjury(normalized)) return null;
  if (record?.manual === true) normalized.manual = true;
  const outcome = getWoundOutcome(location, normalized.severityRoll);
  if (outcome && (!normalized.resultKey || normalized.resultKey === outcome.key)) normalized.status = outcome.status;
  if (outcome?.maxHpPenaltyFormula && (!normalized.resultKey || normalized.resultKey === outcome.key)) {
    // Older Lingering Wounds already reduced max HP by 1; preserve that amount
    // rather than rolling a new penalty during migration or routine reads.
    const penalty = Math.floor(Number(record?.maxHpPenalty));
    normalized.maxHpPenalty = Number.isFinite(penalty) && penalty > 0 ? Math.min(4, penalty) : 1;
  }
  const limbRoll = Math.floor(Number(record?.limbRoll));
  if (["severedTendon", "tornMuscle"].includes(normalized.resultKey) && limbRoll >= 1 && limbRoll <= 4) normalized.limbRoll = limbRoll;
  // Severity codes identify table results only. There are no location counters,
  // progression stages, or condition-history records in the list schema.
  delete normalized.hits;
  delete normalized.history;
  return { id, location, ...normalized };
}

function normalizeInjuryListData(raw) {
  const injuries = [];
  const ids = new Set();
  const append = (record, location, fallbackId) => {
    let id = String(record?.id ?? fallbackId).trim() || fallbackId;
    while (ids.has(id)) id += "-duplicate";
    const injury = normalizeInjury(record, location, id);
    if (injury) { injuries.push(injury); ids.add(id); }
  };
  if (Array.isArray(raw?.injuries)) {
    raw.injuries.forEach((injury, index) => append(injury, injury?.location, `injury-${index}`));
  } else {
    const legacy = Number(raw?.version) === 3 ? normalizeCurrentWoundData(raw) : migrateLegacyWoundData(raw).data;
    for (const { key } of WOUND_LOCATION_RULES) append(legacy.locations[key], key, `legacy-${key}`);
  }
  return { version: INJURY_DATA_VERSION, injuries };
}

function newInjuryId() {
  return globalThis.crypto?.randomUUID?.() ?? `injury-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

async function writeInjuryListData(actor, data) {
  const raw = actor.getFlag("mk-shadowdark", "detailedWounds");
  // Foundry merges object-valued flags; explicitly delete the retired board so
  // its counters and history cannot remain as a second source of wound state.
  const payload = raw?.locations ? { ...data, "-=locations": null } : data;
  return actor.setFlag("mk-shadowdark", "detailedWounds", payload);
}

export { INJURY_DATA_VERSION, injuryOutcome, isActiveInjury, newInjuryId, normalizeInjuryListData, writeInjuryListData };
