import test from "node:test";
import assert from "node:assert/strict";

import {
  CURRENT_WOUND_DATA_VERSION,
  WOUND_MIGRATION_VERSION,
  WOUND_ROLL_TABLE,
  getNextWoundSeverityRoll,
  getPreviousWoundSeverityRoll,
  getWoundLocationForRoll,
  getWoundOutcome,
  getWoundResultForRoll,
  migrateLegacyWoundData,
  normalizeCurrentWoundData
} from "../scripts/detailed-wounds/detailed-wounds-migration.js";
import { classifyWoundRecovery, RECOVERY_KIND } from "../scripts/detailed-wounds/recovery-core.js";

test("Detailed Wounds migration versions are explicit", () => {
  assert.equal(CURRENT_WOUND_DATA_VERSION, 3);
  assert.equal(WOUND_MIGRATION_VERSION, 5);
});

test("version 1 wound arrays migrate into current status and hit counts", () => {
  const { data, needsWrite } = migrateLegacyWoundData({
    version: 1,
    locations: {
      leftArm: [
        { severity: "minor" },
        { severity: "critical" }
      ]
    }
  });

  assert.equal(needsWrite, true);
  assert.deepEqual(data.locations.leftArm, {
    status: "critical",
    hits: 2,
    severityRoll: 0,
    resultKey: null,
    legacy: true,
  });
  assert.equal(data.version, 3);
});

test("legacy abdomen merges into body once during migration", () => {
  const { data, needsWrite } = migrateLegacyWoundData({
    version: 1,
    locations: {
      torso: { status: "wounded", hits: 1 },
      abdomen: { status: "critical", hits: 2 }
    }
  });

  assert.equal(needsWrite, true);
  assert.deepEqual(data.locations.body, {
    status: "critical",
    hits: 3,
    severityRoll: 0,
    resultKey: null,
    legacy: true,
  });
  assert.equal(Object.hasOwn(data.locations, "abdomen"), false);
});

test("current v3 data does not request another migration", () => {
  const current = normalizeCurrentWoundData({
    version: 3,
    locations: Object.fromEntries([
      "head", "rightArm", "leftArm", "body", "rightLeg", "leftLeg"
    ].map(key => [key, { status: "ok", hits: 0, severityRoll: 0, resultKey: null }]))
  });

  const result = migrateLegacyWoundData(current);
  assert.equal(result.needsWrite, false);
  assert.deepEqual(result.data, current);
});

test("normal current-data reads ignore obsolete abdomen instead of re-merging it", () => {
  const normalized = normalizeCurrentWoundData({
    version: 3,
    locations: {
      body: { status: "wounded", hits: 1, severityRoll: 3, resultKey: "cripplingPain" },
      abdomen: { status: "destroyed", hits: 9 }
    }
  });

  assert.deepEqual(normalized.locations.body, {
    status: "wounded",
    hits: 1,
    severityRoll: 3,
    resultKey: "cripplingPain",
  });
});

test("the single d100 covers every result once and uses all six body zones after 40", () => {
  const counts = new Map();
  for (let roll = 1; roll <= 100; roll++) {
    const matches = WOUND_ROLL_TABLE.filter(result => roll >= result.min && roll <= result.max);
    assert.equal(matches.length, 1, `roll ${roll} must match exactly one table entry`);
    const result = getWoundResultForRoll(roll);
    if (roll <= 40) {
      assert.equal(result.location, null);
      assert.equal(result.outcome.key, "scar");
      assert.equal(result.outcome.label, "Just a Scar");
      assert.equal(getWoundLocationForRoll(roll), null);
    } else {
      counts.set(result.location, (counts.get(result.location) ?? 0) + 1);
      assert.equal(getWoundLocationForRoll(roll).key, result.location);
      assert.notEqual(result.outcome.key, "scar");
      assert.equal(getWoundOutcome(result.location, result.severityRoll), result.outcome);
    }
  }
  assert.equal(counts.size, 6);
  assert.equal([...counts.values()].reduce((sum, count) => sum + count, 0), 60);
});

test("the d100 table places temporary injuries before permanent losses and death", () => {
  const expected = [
    [41, 46, "head", "concussion"],
    [47, 52, "rightArm", "cripplingPain"],
    [53, 58, "leftArm", "cripplingPain"],
    [59, 64, "body", "cripplingPain"],
    [65, 70, "rightLeg", "cripplingPain"],
    [71, 76, "leftLeg", "cripplingPain"],
    [77, 77, "head", "brokenJaw"],
    [78, 78, "rightArm", "brokenArm"],
    [79, 79, "leftArm", "brokenArm"],
    [80, 81, "rightLeg", "brokenLeg"],
    [82, 83, "leftLeg", "brokenLeg"],
    [84, 84, "body", "internalOrganBleeding"],
    [85, 86, "rightArm", "lostFingers"],
    [87, 88, "leftArm", "lostFingers"],
    [89, 89, "head", "earDamage"],
    [90, 90, "head", "lostTeeth"],
    [91, 91, "head", "lostEye"],
    [92, 92, "rightArm", "lostHand"],
    [93, 93, "leftArm", "lostHand"],
    [94, 94, "rightLeg", "lostFoot"],
    [95, 95, "leftLeg", "lostFoot"],
    [96, 96, "rightArm", "lostArm"],
    [97, 97, "leftArm", "lostArm"],
    [98, 98, "rightLeg", "lostLeg"],
    [99, 99, "leftLeg", "lostLeg"],
    [100, 100, "head", "instantDeath"]
  ];

  assert.deepEqual(WOUND_ROLL_TABLE.slice(1).map(result => [
    result.min, result.max, result.location, result.outcome.key
  ]), expected);

  for (let roll = 41; roll <= 100; roll++) {
    const result = getWoundResultForRoll(roll);
    const kind = classifyWoundRecovery(result.location, {
      status: result.outcome.status, severityRoll: result.severityRoll, resultKey: result.outcome.key
    }).kind;
    const lasting = kind === RECOVERY_KIND.PERMANENT || kind === RECOVERY_KIND.CATASTROPHIC;
    assert.equal(lasting, roll >= 85, `permanence ordering at ${roll}`);
    assert.equal(Boolean(result.outcome.fatal), roll === 100);
    assert.equal(result.outcome.save, undefined);
  }
});

test("new permanent wounds follow their location's progression without renumbering saved losses", () => {
  for (const [location, steps] of [
    ["head", [3, 7, 11, 8, 9, 10]],
    ["rightArm", [3, 7, 11, 9, 10]],
    ["leftArm", [3, 7, 11, 9, 10]],
    ["body", [3, 9]]
  ]) {
    for (let index = 0; index < steps.length - 1; index++) {
      assert.equal(getNextWoundSeverityRoll(steps[index], location), steps[index + 1]);
      assert.equal(getPreviousWoundSeverityRoll(steps[index + 1], location), steps[index]);
    }
  }
  assert.equal(getWoundOutcome("head", 11).permanent, true);
  assert.equal(getWoundOutcome("rightArm", 11).permanent, true);
  assert.deepEqual(getWoundOutcome("rightArm", 11).changes, [["dex", -1]]);
});

test("removed broken ribs become body pain with the same penalty and history", () => {
  const source = normalizeCurrentWoundData({ version: 3, locations: {} });
  source.locations.body = {
    status: "wounded", hits: 1, severityRoll: 7, resultKey: "brokenRibs",
    history: [{ id: "ribs", note: "Ogre strike" }]
  };
  const migrated = migrateLegacyWoundData(source);
  assert.equal(migrated.needsWrite, true);
  assert.equal(migrated.data.locations.body.resultKey, "cripplingPain");
  assert.equal(migrated.data.locations.body.history[0].note, "Ogre strike");
  assert.deepEqual(getWoundOutcome("body", migrated.data.locations.body.severityRoll).changes, [["con", -1]]);
  assert.equal(migrateLegacyWoundData(migrated.data).needsWrite, false);
});

test("d100 rolls are bounded without changing stored severity codes", () => {
  assert.equal(getWoundResultForRoll(0).outcome.key, "scar");
  assert.equal(getWoundResultForRoll(101).outcome.key, "instantDeath");
  assert.equal(getWoundResultForRoll(90).severityRoll, 8);
  assert.equal(getWoundResultForRoll(96).severityRoll, 10);
});

test("severity outcomes preserve the requested location consequences", () => {
  assert.equal(getWoundOutcome("head", 10).fatal, true);
  assert.equal(getWoundOutcome("body", 10).key, "internalOrganBleeding");
  assert.equal(getWoundOutcome("body", 10).save, undefined);
  assert.equal(getWoundOutcome("body", 10).bleeding, true);
  assert.equal(getWoundOutcome("body", 10).consequence, "Bleeding; -1 CON.");
  assert.deepEqual(getWoundOutcome("body", 10).changes, [["con", -1]]);
  assert.equal(getWoundOutcome("rightArm", 8).key, "brokenArm");
  assert.deepEqual(getWoundOutcome("rightArm", 9).changes, [["dex", -1], ["str", -1]]);
  assert.equal(getWoundOutcome("leftLeg", 3).prone, true);
});

test("saved heart wounds migrate once to nonfatal internal bleeding and retain their history", () => {
  const current = normalizeCurrentWoundData({
    version: 3,
    locations: {
      head: { status: "wounded", hits: 1, severityRoll: 7, resultKey: "brokenJaw", durationValue: 4 }
    }
  });
  current.locations.body = {
    status: "destroyed", hits: 2, severityRoll: 10, resultKey: "heart",
    saveTotal: 8, saveSuccess: false, history: [{ id: "old-heart", note: "Ogre strike" }]
  };

  const migrated = migrateLegacyWoundData(current);
  assert.equal(migrated.needsWrite, true);
  const body = migrated.data.locations.body;
  assert.equal(body.resultKey, "internalOrganBleeding");
  assert.equal(body.status, "critical");
  assert.equal(body.severityRoll, 9);
  assert.equal(body.hits, 2);
  assert.equal(body.history[0].note, "Ogre strike");
  assert.equal(Object.hasOwn(body, "saveTotal"), false);
  assert.equal(Object.hasOwn(body, "saveSuccess"), false);
  assert.deepEqual(migrated.data.locations.head, current.locations.head);
  assert.deepEqual(normalizeCurrentWoundData(current), migrated.data);
  assert.equal(migrateLegacyWoundData(migrated.data).needsWrite, false);
  assert.equal(current.locations.body.resultKey, "heart");
});

test("a saved maximum-severity body wound without a result key also becomes internal bleeding", () => {
  const current = normalizeCurrentWoundData({ version: 3, locations: {} });
  current.locations.body = { status: "destroyed", hits: 1, severityRoll: 10, resultKey: null };

  const migrated = migrateLegacyWoundData(current);
  assert.equal(migrated.needsWrite, true);
  assert.equal(migrated.data.locations.body.status, "critical");
  assert.equal(migrated.data.locations.body.resultKey, "internalOrganBleeding");
  assert.equal(migrateLegacyWoundData(migrated.data).needsWrite, false);
});
