import { normalizeWoundHistory } from "./history-core.js";

const CURRENT_WOUND_DATA_VERSION = 3;
// Refresh permanent limb-loss CON penalties without rerolling saved injuries.
const WOUND_MIGRATION_VERSION = 12;

const STATUS_RANKS = Object.freeze({
  ok: 1,
  wounded: 2,
  critical: 3,
  destroyed: 4
});

const WOUND_LOCATION_RULES = Object.freeze([
  { key: "head", label: "Head", table: "head" },
  { key: "rightArm", label: "Right Arm", table: "arms" },
  { key: "leftArm", label: "Left Arm", table: "arms" },
  { key: "body", label: "Body", table: "body" },
  { key: "rightLeg", label: "Right Leg", table: "legs" },
  { key: "leftLeg", label: "Left Leg", table: "legs" }
]);

const LOCATION_KEYS = Object.freeze(WOUND_LOCATION_RULES.map(location => location.key));

const LEGACY_LOCATION_KEYS = Object.freeze([
  "head",
  "leftArm",
  "leftHand",
  "leftLeg",
  "leftFoot",
  "torso",
  "abdomen",
  "rightArm",
  "rightHand",
  "rightLeg",
  "rightFoot"
]);

const LEGACY_SEVERITY_RANKS = Object.freeze({
  minor: 2,
  moderate: 2,
  severe: 3,
  critical: 3
});

const WOUND_TABLES = Object.freeze({
  head: Object.freeze([
    Object.freeze({
      min: 1,
      max: 2,
      key: "scar",
      label: "Just a Scar",
      status: "ok",
      consequence: "A scar only."
    }),
    Object.freeze({
      min: 3,
      max: 6,
      key: "bellRung",
      label: "Bell Rung",
      status: "wounded",
      consequence: "You're utterly disoriented for 1d4 rounds.",
      durationFormula: "1d4",
      durationUnit: "rounds"
    }),
    Object.freeze({
      min: 7,
      max: 7,
      key: "brokenJaw",
      label: "Broken Jaw",
      status: "wounded",
      legacyOnly: true,
      consequence: "Cannot speak or cast spells for 2d6 days of rest.",
      durationFormula: "2d6",
      durationUnit: "days"
    }),
    Object.freeze({
      min: 18,
      max: 18,
      key: "sandEverywhere",
      label: "Sand Everywhere",
      status: "wounded",
      consequence: "You're blinded for 1d4 rounds.",
      durationFormula: "1d4",
      durationUnit: "rounds",
      statusEffect: "blind"
    }),
    Object.freeze({
      min: 12,
      max: 12,
      key: "disfigured",
      label: "Disfigured",
      status: "critical",
      consequence: "You permanently lose 1 point of CHA.",
      changes: Object.freeze([["cha", -1]]),
      permanent: true
    }),
    Object.freeze({
      min: 13,
      max: 13,
      key: "lostTongue",
      label: "Lost Tongue",
      status: "critical",
      legacyOnly: true,
      consequence: "Permanent loss of speech.",
      permanent: true
    }),
    Object.freeze({
      min: 17,
      max: 17,
      key: "brainDamage",
      label: "Brain Damage",
      status: "critical",
      consequence: "You permanently lose 1 point of INT.",
      changes: Object.freeze([["int", -1]]),
      permanent: true
    }),
    Object.freeze({
      min: 11,
      max: 11,
      key: "ringingEars",
      label: "Ringing Ears",
      status: "critical",
      consequence: "You permanently lose 1 point of WIS.",
      changes: Object.freeze([["wis", -1]]),
      permanent: true
    }),
    Object.freeze({
      min: 9,
      max: 9,
      key: "blinded",
      label: "Blinded",
      status: "critical",
      consequence: "You lose an eye. DISADV on sight-based checks.",
      permanent: true
    }),
    Object.freeze({
      min: 10,
      max: 10,
      key: "instantDeath",
      label: "Instant Death",
      status: "destroyed",
      consequence: "Instant death.",
      fatal: true
    })
  ]),
  body: Object.freeze([
    Object.freeze({
      min: 1,
      max: 2,
      key: "scar",
      label: "Just a Scar",
      status: "ok",
      consequence: "A scar only."
    }),
    Object.freeze({
      min: 3,
      max: 8,
      key: "cripplingPain",
      label: "Crippling Pain",
      status: "wounded",
      consequence: "-1 CON.",
      changes: Object.freeze([["con", -1]])
    }),
    Object.freeze({
      min: 9,
      max: 10,
      key: "internalOrganBleeding",
      label: "Internal Organ Bleeding",
      status: "critical",
      legacyOnly: true,
      consequence: "Bleeding; -1 CON.",
      changes: Object.freeze([["con", -1]]),
      bleeding: true
    }),
    Object.freeze({
      min: 20,
      max: 20,
      key: "shattered",
      label: "Shattered",
      status: "wounded",
      consequence: "One piece of gear you wield is destroyed."
    }),
    Object.freeze({
      min: 19,
      max: 19,
      key: "stubbornBleed",
      label: "Stubborn Bleed",
      status: "critical",
      consequence: "Lose 1d4 HP per round for 1d4 rounds.",
      damageFormula: "1d4",
      durationFormula: "1d4",
      durationUnit: "rounds"
    }),
    Object.freeze({
      min: 16,
      max: 16,
      key: "lingeringWound",
      label: "Lingering Wound",
      status: "critical",
      consequence: "Your maximum HP is temporarily reduced by 1d4 until this wound is removed.",
      maxHpPenaltyFormula: "1d4"
    }),
    Object.freeze({
      min: 21,
      max: 21,
      key: "rupturedOrgan",
      label: "Ruptured Organ",
      status: "critical",
      consequence: "You permanently lose 1 point of CON.",
      changes: Object.freeze([["con", -1]]),
      permanent: true
    })
  ]),
  arms: Object.freeze([
    Object.freeze({
      min: 1,
      max: 2,
      key: "scar",
      label: "Just a Scar",
      status: "ok",
      consequence: "A scar only."
    }),
    Object.freeze({
      min: 3,
      max: 6,
      key: "cripplingPain",
      label: "Crippling Pain",
      status: "wounded",
      consequence: "-1 CON.",
      changes: Object.freeze([["con", -1]])
    }),
    Object.freeze({
      min: 7,
      max: 8,
      key: "brokenArm",
      label: "Broken Arm",
      status: "wounded",
      legacyOnly: true,
      consequence: "2d6 days of rest.",
      durationFormula: "2d6",
      durationUnit: "days"
    }),
    Object.freeze({
      min: 11,
      max: 11,
      key: "lostFingers",
      label: "Lost Fingers",
      status: "critical",
      consequence: "Lose 1d4 fingers; -1 DEX permanently. At 4 fingers lost on this hand, the hand is lopped off.",
      changes: Object.freeze([["dex", -1]]),
      permanent: true
    }),
    Object.freeze({
      min: 9,
      max: 9,
      key: "lostHand",
      label: "Lost Hand",
      status: "critical",
      consequence: "-1 DEX, -1 STR, and -1 CON.",
      changes: Object.freeze([["dex", -1], ["str", -1], ["con", -1]])
    }),
    Object.freeze({
      min: 10,
      max: 10,
      key: "lostArm",
      label: "Lost Arm",
      status: "critical",
      lopOnly: true,
      consequence: "-1 DEX, -1 STR, and -1 CON.",
      changes: Object.freeze([["dex", -1], ["str", -1], ["con", -1]])
    })
  ]),
  legs: Object.freeze([
    Object.freeze({
      min: 1,
      max: 2,
      key: "scar",
      label: "Just a Scar",
      status: "ok",
      consequence: "A scar only."
    }),
    Object.freeze({
      min: 3,
      max: 6,
      key: "cripplingPain",
      label: "Crippling Pain",
      status: "wounded",
      consequence: "-1 CON.",
      changes: Object.freeze([["con", -1]])
    }),
    Object.freeze({
      min: 7,
      max: 8,
      key: "brokenLeg",
      label: "Broken Leg",
      status: "wounded",
      legacyOnly: true,
      consequence: "2d6 days of rest.",
      durationFormula: "2d6",
      durationUnit: "days"
    }),
    Object.freeze({
      min: 15,
      max: 15,
      key: "severedTendon",
      label: "Severed Tendon",
      status: "critical",
      consequence: "You permanently lose 1 point of DEX.",
      changes: Object.freeze([["dex", -1]]),
      permanent: true
    }),
    Object.freeze({
      min: 14,
      max: 14,
      key: "tornMuscle",
      label: "Torn Muscle",
      status: "critical",
      consequence: "You permanently lose 1 point of STR.",
      changes: Object.freeze([["str", -1]]),
      permanent: true
    }),
    Object.freeze({
      min: 9,
      max: 9,
      key: "lostFoot",
      label: "Lost Foot",
      status: "critical",
      lopOnly: true,
      consequence: "Cannot run; -1 DEX, -1 STR, and -1 CON.",
      changes: Object.freeze([["dex", -1], ["str", -1], ["con", -1]])
    }),
    Object.freeze({
      min: 10,
      max: 10,
      key: "lostLeg",
      label: "Lost Leg",
      status: "critical",
      lopOnly: true,
      consequence: "-1 DEX, -1 STR, and -1 CON.",
      changes: Object.freeze([["dex", -1], ["str", -1], ["con", -1]])
    })
  ])
});

// New outcomes use unused codes rather than renumbering saved injuries.
// The table order, not the numeric code, determines worsening and improvement.
const MAX_WOUND_SEVERITY = 21;
const LOP_OUTCOME = Object.freeze({
  key: "lop",
  label: "Lop",
  status: "critical",
  consequence: "You lose a limb. 1d4: 1 Leg, 2 Arm, 3 Foot, 4 Hand (lose 1d4 fingers; all 4 means Lost Hand).",
  permanent: true
});
const WOUND_ROLL_TABLE = Object.freeze([
  [1, 40, null, 1],
  [41, 46, "rightArm", 3],
  [47, 52, "leftArm", 3],
  [53, 58, "body", 3],
  [59, 64, "rightLeg", 3],
  [65, 70, "leftLeg", 3],
  [71, 76, "body", 20],
  [77, 78, "body", 19],
  [79, 80, "head", 3],
  [81, 82, "head", 18],
  [83, 84, "body", 16],
  [85, 86, "body", 21],
  [87, 88, null, 15, getWoundOutcome("rightLeg", 15)],
  [89, 90, null, 14, getWoundOutcome("rightLeg", 14)],
  [91, 92, "head", 12],
  [93, 94, "head", 17],
  [95, 96, "head", 11],
  [97, 97, "head", 9],
  [98, 99, null, 0, LOP_OUTCOME],
  [100, 100, "head", 10]
].map(([min, max, location, severityRoll, outcome]) => Object.freeze({
  min, max, location, severityRoll,
  outcome: outcome ?? (location ? getWoundOutcome(location, severityRoll) : WOUND_TABLES.head[0])
})));

const LEGACY_TO_CURRENT = Object.freeze({
  head: Object.freeze(["head"]),
  rightArm: Object.freeze(["rightArm", "rightHand"]),
  leftArm: Object.freeze(["leftArm", "leftHand"]),
  body: Object.freeze(["body", "torso", "abdomen"]),
  rightLeg: Object.freeze(["rightLeg", "rightFoot"]),
  leftLeg: Object.freeze(["leftLeg", "leftFoot"])
});

function clonePlain(value) {
  if (!value || typeof value !== "object") return {};
  return JSON.parse(JSON.stringify(value));
}

function statusForRank(rank) {
  return Object.entries(STATUS_RANKS).find(([, value]) => value === rank)?.[0] ?? "ok";
}

function normalizeLegacyStatus(value) {
  const directStatus = value && !Array.isArray(value) && typeof value === "object"
    ? String(value.status ?? value.level ?? "").toLowerCase()
    : "";
  const normalizedStatus = directStatus === "wound" ? "wounded" : directStatus;
  if (STATUS_RANKS[normalizedStatus]) return normalizedStatus;

  if (!Array.isArray(value) || value.length === 0) return "ok";

  const highestRank = value.reduce(
    (rank, wound) => Math.max(rank, LEGACY_SEVERITY_RANKS[String(wound?.severity ?? "").toLowerCase()] ?? 1),
    1
  );
  return statusForRank(highestRank);
}

function clampInteger(value, minimum, maximum) {
  const number = Math.floor(Number(value));
  if (!Number.isFinite(number)) return minimum;
  return Math.min(Math.max(number, minimum), maximum);
}

function isRetiredHeartWound(locationKey, wound) {
  if (locationKey !== "body") return false;
  const resultKey = String(wound?.resultKey ?? "").trim();
  return resultKey === "heart" || (!resultKey && Number(wound?.severityRoll) === 10);
}

function isRetiredRibWound(locationKey, wound) {
  return locationKey === "body" && wound?.resultKey === "brokenRibs";
}

function hasOutdatedLimbLossStatus(locationKey, wound) {
  if (normalizeLegacyStatus(wound) !== "destroyed") return false;
  const outcome = getWoundOutcome(locationKey, wound?.severityRoll);
  return ["lostArm", "lostLeg"].includes(outcome?.key)
    && (!wound?.resultKey || wound.resultKey === outcome.key);
}

function getRetiredHeadResult(locationKey, wound) {
  if (locationKey !== "head") return null;
  const resultKey = String(wound?.resultKey ?? "").trim();
  if (resultKey === "concussion") {
    return { key: "bellRung", severityRoll: clampInteger(wound.severityRoll, 3, 6) };
  }
  if (["lostNose", "lostTeeth"].includes(resultKey)
    || (!resultKey && Number(wound?.severityRoll) === 8)) return { key: "disfigured", severityRoll: 12 };
  if (resultKey === "earDamage") return { key: "ringingEars", severityRoll: 11 };
  if (resultKey === "lostEye") return { key: "blinded", severityRoll: 9 };
  return null;
}

function normalizeWoundLocation(value, locationKey = null) {
  const objectValue = value && !Array.isArray(value) && typeof value === "object" ? value : null;
  const status = normalizeLegacyStatus(value);
  const hits = Array.isArray(value)
    ? value.length
    : Math.max(0, Math.floor(Number(objectValue?.hits) || (status === "ok" ? 0 : 1)));
  const severityRoll = clampInteger(objectValue?.severityRoll ?? 0, 0, MAX_WOUND_SEVERITY);
  const resultKey = typeof objectValue?.resultKey === "string" && objectValue.resultKey.trim()
    ? objectValue.resultKey.trim()
    : null;
  const normalized = {
    status,
    hits,
    severityRoll,
    resultKey
  };

  // Retire the former lethal body result without replaying its saving throw.
  const retiredHeart = isRetiredHeartWound(locationKey, normalized);
  if (retiredHeart) {
    normalized.status = "critical";
    normalized.severityRoll = 9;
    normalized.resultKey = "internalOrganBleeding";
  }
  if (isRetiredRibWound(locationKey, normalized)) {
    normalized.status = "wounded";
    normalized.severityRoll = 3;
    normalized.resultKey = "cripplingPain";
  }
  if (hasOutdatedLimbLossStatus(locationKey, normalized)) normalized.status = "critical";
  const retiredHead = getRetiredHeadResult(locationKey, normalized);
  if (retiredHead) {
    normalized.status = "critical";
    normalized.severityRoll = retiredHead.severityRoll;
    normalized.resultKey = retiredHead.key;
  }

  if (["rightArm", "leftArm"].includes(locationKey) && ["lostFingers", "lostHand"].includes(normalized.resultKey)) {
    for (const key of ["fingersLost", "fingerLossRoll"]) {
      const count = Number(objectValue?.[key]);
      if (Number.isFinite(count) && count > 0) normalized[key] = clampInteger(count, 1, 4);
    }
    if (normalized.resultKey === "lostFingers" && normalized.fingersLost === 4) {
      normalized.status = "critical";
      normalized.severityRoll = 9;
      normalized.resultKey = "lostHand";
    }
  }
  if (["rightArm", "leftArm", "rightLeg", "leftLeg"].includes(locationKey)
    && Number(objectValue?.lopRoll) >= 1) normalized.lopRoll = clampInteger(objectValue.lopRoll, 1, 4);

  if (objectValue?.legacy === true) normalized.legacy = true;

  const durationValue = Math.floor(Number(objectValue?.durationValue));
  if (Number.isFinite(durationValue) && durationValue > 0) normalized.durationValue = durationValue;
  if (typeof objectValue?.roundCombatId === "string" && objectValue.roundCombatId) {
    normalized.roundCombatId = objectValue.roundCombatId;
    normalized.roundProcessed = clampInteger(objectValue.roundProcessed, 0, Number.MAX_SAFE_INTEGER);
  }
  const pending = objectValue?.pendingBleed;
  if (locationKey === "body" && pending && typeof pending.id === "string"
    && Number.isFinite(pending.beforeHp) && Number.isFinite(pending.afterHp)
    && Number.isFinite(pending.amount) && pending.amount >= 1 && pending.amount <= 4
    && Number.isFinite(pending.durationBefore) && pending.durationBefore > 0) {
    normalized.pendingBleed = {
      id: pending.id,
      beforeHp: Math.max(0, pending.beforeHp),
      afterHp: Math.max(0, pending.afterHp),
      amount: Math.floor(pending.amount),
      durationBefore: Math.floor(pending.durationBefore),
      attempted: pending.attempted === true,
      combatId: typeof pending.combatId === "string" ? pending.combatId : "",
      round: clampInteger(pending.round, 0, Number.MAX_SAFE_INTEGER)
    };
  }

  const saveTotal = Number(objectValue?.saveTotal);
  if (!retiredHeart && Number.isFinite(saveTotal)) normalized.saveTotal = saveTotal;
  if (!retiredHeart && typeof objectValue?.saveSuccess === "boolean") normalized.saveSuccess = objectValue.saveSuccess;

  const history = normalizeWoundHistory(objectValue?.history);
  if (history.length) normalized.history = history;

  return normalized;
}

function normalizeCurrentWoundData(raw) {
  const source = clonePlain(raw);
  const data = { version: CURRENT_WOUND_DATA_VERSION, locations: {} };

  for (const key of LOCATION_KEYS) {
    data.locations[key] = normalizeWoundLocation(source.locations?.[key], key);
  }

  return data;
}

function isCurrentLocation(value) {
  return Boolean(
    value
    && !Array.isArray(value)
    && typeof value === "object"
    && STATUS_RANKS[String(value.status ?? "").toLowerCase()]
    && Number.isFinite(Number(value.hits))
    && Number(value.hits) >= 0
    && Number.isFinite(Number(value.severityRoll))
    && Number(value.severityRoll) >= 0
    && Number(value.severityRoll) <= MAX_WOUND_SEVERITY
    && (value.resultKey === null || typeof value.resultKey === "string" || value.resultKey === undefined)
    && (value.history === undefined || Array.isArray(value.history))
  );
}

function getWoundLocationForRoll(locationRoll) {
  const result = getWoundResultForRoll(locationRoll);
  return WOUND_LOCATION_RULES.find(location => location.key === result.location) ?? null;
}

function getWoundResultForRoll(woundRoll) {
  const roll = clampInteger(woundRoll, 1, 100);
  return WOUND_ROLL_TABLE.find(result => roll >= result.min && roll <= result.max);
}

function getWoundOutcome(locationKey, severityRoll) {
  const location = WOUND_LOCATION_RULES.find(entry => entry.key === locationKey);
  const table = location ? WOUND_TABLES[location.table] : null;
  const roll = clampInteger(severityRoll, 1, MAX_WOUND_SEVERITY);
  const outcome = table?.find(entry => roll >= entry.min && roll <= entry.max);
  if (outcome) return outcome;
  // Tendon and muscle results share their mechanics across all limb types;
  // retain existing severity codes and the legacy location tables unchanged.
  return location?.table === "arms" ? WOUND_TABLES.legs.find(entry => (
    ["severedTendon", "tornMuscle"].includes(entry.key) && roll >= entry.min && roll <= entry.max
  )) ?? null : null;
}

function getWoundSeverityRank(locationKey, severityRoll) {
  const location = WOUND_LOCATION_RULES.find(entry => entry.key === locationKey);
  const table = location ? WOUND_TABLES[location.table] : null;
  return table?.indexOf(getWoundOutcome(locationKey, severityRoll)) ?? -1;
}

function getNextWoundSeverityRoll(severityRoll, locationKey) {
  const location = WOUND_LOCATION_RULES.find(entry => entry.key === locationKey);
  const table = location ? WOUND_TABLES[location.table] : null;
  if (!table) return 0;
  const rank = getWoundSeverityRank(locationKey, severityRoll);
  const next = table.slice(rank + 1).find(outcome => !outcome.legacyOnly && !outcome.lopOnly);
  return next?.min ?? table[rank]?.max ?? 0;
}

function getPreviousWoundSeverityRoll(severityRoll, locationKey) {
  const location = WOUND_LOCATION_RULES.find(entry => entry.key === locationKey);
  const table = location ? WOUND_TABLES[location.table] : null;
  const rank = getWoundSeverityRank(locationKey, severityRoll);
  if (rank <= 1) return 0;
  const previous = table.slice(0, rank).reverse().find(outcome => !outcome.legacyOnly);
  return previous?.status === "ok" ? 0 : previous?.min ?? 0;
}

function mergeLegacyLocations(sourceLocations, keys) {
  const records = keys
    .filter(key => Object.prototype.hasOwnProperty.call(sourceLocations, key))
    .map(key => normalizeWoundLocation(sourceLocations[key]));
  if (!records.length) return normalizeWoundLocation(null);

  const highestRank = records.reduce(
    (rank, record) => Math.max(rank, STATUS_RANKS[record.status] ?? 1),
    1
  );
  const hits = records.reduce((total, record) => total + Math.max(0, Number(record.hits) || 0), 0);

  return {
    status: statusForRank(highestRank),
    hits,
    severityRoll: 0,
    resultKey: null,
    legacy: true
  };
}

function migrateLegacyWoundData(raw) {
  const source = clonePlain(raw);
  const locations = source.locations && typeof source.locations === "object" && !Array.isArray(source.locations)
    ? source.locations
    : {};
  const data = { version: CURRENT_WOUND_DATA_VERSION, locations: {} };
  const hasCompleteCurrentData = Number(source.version) === CURRENT_WOUND_DATA_VERSION
    && LOCATION_KEYS.every(key => isCurrentLocation(locations[key]));

  if (hasCompleteCurrentData) {
    for (const key of LOCATION_KEYS) data.locations[key] = normalizeWoundLocation(locations[key], key);

    const hasObsoleteLocations = Object.keys(locations).some(key => !LOCATION_KEYS.includes(key));
    return { data, needsWrite: hasObsoleteLocations
      || isRetiredHeartWound("body", locations.body)
      || isRetiredRibWound("body", locations.body)
      || Boolean(getRetiredHeadResult("head", locations.head))
      || LOCATION_KEYS.some(key => hasOutdatedLimbLossStatus(key, locations[key])) };
  }

  for (const location of WOUND_LOCATION_RULES) {
    data.locations[location.key] = mergeLegacyLocations(locations, LEGACY_TO_CURRENT[location.key]);
  }

  return {
    data,
    needsWrite: Number(source.version) !== CURRENT_WOUND_DATA_VERSION
      || Object.keys(locations).some(key => !LOCATION_KEYS.includes(key))
      || LOCATION_KEYS.some(key => !isCurrentLocation(locations[key]))
  };
}

export {
  CURRENT_WOUND_DATA_VERSION,
  LEGACY_LOCATION_KEYS,
  LOCATION_KEYS,
  MAX_WOUND_SEVERITY,
  STATUS_RANKS,
  WOUND_LOCATION_RULES,
  WOUND_MIGRATION_VERSION,
  WOUND_ROLL_TABLE,
  WOUND_TABLES,
  getNextWoundSeverityRoll,
  getPreviousWoundSeverityRoll,
  getWoundLocationForRoll,
  getWoundOutcome,
  getWoundResultForRoll,
  getWoundSeverityRank,
  migrateLegacyWoundData,
  normalizeCurrentWoundData,
  normalizeWoundLocation
};
