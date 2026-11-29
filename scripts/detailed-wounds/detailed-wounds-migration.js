import { normalizeWoundHistory } from "./history-core.js";

const CURRENT_WOUND_DATA_VERSION = 3;
// Refresh saved penalties and retire the removed body results.
const WOUND_MIGRATION_VERSION = 5;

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
      key: "concussion",
      label: "Concussion",
      status: "wounded",
      consequence: "DISADV on all checks and attacks for 1d4 rounds.",
      durationFormula: "1d4",
      durationUnit: "rounds"
    }),
    Object.freeze({
      min: 7,
      max: 7,
      key: "brokenJaw",
      label: "Broken Jaw",
      status: "wounded",
      consequence: "Cannot speak or cast spells for 2d6 days of rest.",
      durationFormula: "2d6",
      durationUnit: "days"
    }),
    Object.freeze({
      min: 11,
      max: 11,
      key: "earDamage",
      label: "Ear Damage",
      status: "critical",
      consequence: "DISADV on hearing-based WIS checks permanently.",
      permanent: true
    }),
    Object.freeze({
      min: 8,
      max: 8,
      key: "lostTeeth",
      label: "Lost Teeth",
      status: "critical",
      consequence: "-1 CHA permanently.",
      changes: Object.freeze([["cha", -1]]),
      permanent: true
    }),
    Object.freeze({
      min: 9,
      max: 9,
      key: "lostEye",
      label: "Lost Eye",
      status: "critical",
      consequence: "DISADV on WIS checks permanently.",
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
      consequence: "Bleeding; -1 CON.",
      changes: Object.freeze([["con", -1]]),
      bleeding: true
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
      consequence: "-1 CON; drop anything held in that hand.",
      changes: Object.freeze([["con", -1]])
    }),
    Object.freeze({
      min: 7,
      max: 8,
      key: "brokenArm",
      label: "Broken Arm",
      status: "wounded",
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
      consequence: "-1 DEX permanently.",
      changes: Object.freeze([["dex", -1]]),
      permanent: true
    }),
    Object.freeze({
      min: 9,
      max: 9,
      key: "lostHand",
      label: "Lost Hand",
      status: "critical",
      consequence: "-1 DEX and -1 STR.",
      changes: Object.freeze([["dex", -1], ["str", -1]])
    }),
    Object.freeze({
      min: 10,
      max: 10,
      key: "lostArm",
      label: "Lost Arm",
      status: "destroyed",
      consequence: "Bleeding; -2 DEX and -2 STR.",
      changes: Object.freeze([["dex", -2], ["str", -2]]),
      bleeding: true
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
      consequence: "-1 CON; fall prone.",
      changes: Object.freeze([["con", -1]]),
      prone: true
    }),
    Object.freeze({
      min: 7,
      max: 8,
      key: "brokenLeg",
      label: "Broken Leg",
      status: "wounded",
      consequence: "2d6 days of rest.",
      durationFormula: "2d6",
      durationUnit: "days"
    }),
    Object.freeze({
      min: 9,
      max: 9,
      key: "lostFoot",
      label: "Lost Foot",
      status: "critical",
      consequence: "Cannot run; -1 DEX and -1 STR.",
      changes: Object.freeze([["dex", -1], ["str", -1]])
    }),
    Object.freeze({
      min: 10,
      max: 10,
      key: "lostLeg",
      label: "Lost Leg",
      status: "destroyed",
      consequence: "Bleeding; -2 DEX and -2 STR.",
      changes: Object.freeze([["dex", -2], ["str", -2]]),
      bleeding: true
    })
  ])
});

// New outcomes use unused codes rather than renumbering saved injuries.
// The table order, not the numeric code, determines worsening and improvement.
const MAX_WOUND_SEVERITY = 11;
const WOUND_ROLL_TABLE = Object.freeze([
  [1, 40, null, 1],
  [41, 46, "head", 3],
  [47, 52, "rightArm", 3],
  [53, 58, "leftArm", 3],
  [59, 64, "body", 3],
  [65, 70, "rightLeg", 3],
  [71, 76, "leftLeg", 3],
  [77, 77, "head", 7],
  [78, 78, "rightArm", 7],
  [79, 79, "leftArm", 7],
  [80, 81, "rightLeg", 7],
  [82, 83, "leftLeg", 7],
  [84, 84, "body", 9],
  [85, 86, "rightArm", 11],
  [87, 88, "leftArm", 11],
  [89, 89, "head", 11],
  [90, 90, "head", 8],
  [91, 91, "head", 9],
  [92, 92, "rightArm", 9],
  [93, 93, "leftArm", 9],
  [94, 94, "rightLeg", 9],
  [95, 95, "leftLeg", 9],
  [96, 96, "rightArm", 10],
  [97, 97, "leftArm", 10],
  [98, 98, "rightLeg", 10],
  [99, 99, "leftLeg", 10],
  [100, 100, "head", 10]
].map(([min, max, location, severityRoll]) => Object.freeze({
  min, max, location, severityRoll,
  outcome: location ? getWoundOutcome(location, severityRoll) : WOUND_TABLES.head[0]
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

  if (objectValue?.legacy === true) normalized.legacy = true;

  const durationValue = Math.floor(Number(objectValue?.durationValue));
  if (Number.isFinite(durationValue) && durationValue > 0) normalized.durationValue = durationValue;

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
  return table?.find(outcome => roll >= outcome.min && roll <= outcome.max) ?? null;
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
  return rank >= table.length - 1 ? table.at(-1).max : table[rank + 1].min;
}

function getPreviousWoundSeverityRoll(severityRoll, locationKey) {
  const location = WOUND_LOCATION_RULES.find(entry => entry.key === locationKey);
  const table = location ? WOUND_TABLES[location.table] : null;
  const rank = getWoundSeverityRank(locationKey, severityRoll);
  return rank <= 1 ? 0 : table[rank - 1].min;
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
      || isRetiredRibWound("body", locations.body) };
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
