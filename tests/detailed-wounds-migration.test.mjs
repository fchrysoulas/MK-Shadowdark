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
  assert.equal(WOUND_MIGRATION_VERSION, 12);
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
    } else if (["lop", "severedTendon", "tornMuscle"].includes(result.outcome.key)) {
      assert.equal(result.location, null);
      assert.equal(getWoundLocationForRoll(roll), null);
      assert.equal(result.outcome.status, "critical");
    } else {
      counts.set(result.location, (counts.get(result.location) ?? 0) + 1);
      assert.equal(getWoundLocationForRoll(roll).key, result.location);
      assert.notEqual(result.outcome.key, "scar");
      assert.equal(getWoundOutcome(result.location, result.severityRoll), result.outcome);
    }
  }
  assert.equal(counts.size, 6);
  assert.equal([...counts.values()].reduce((sum, count) => sum + count, 0), 54);
});

test("the d100 table places temporary injuries before permanent losses and death", () => {
  const expected = [
    [41, 46, "rightArm", "cripplingPain"],
    [47, 52, "leftArm", "cripplingPain"],
    [53, 58, "body", "cripplingPain"],
    [59, 64, "rightLeg", "cripplingPain"],
    [65, 70, "leftLeg", "cripplingPain"],
    [71, 76, "body", "shattered"],
    [77, 78, "body", "stubbornBleed"],
    [79, 80, "head", "bellRung"],
    [81, 82, "head", "sandEverywhere"],
    [83, 84, "body", "lingeringWound"],
    [85, 86, "body", "rupturedOrgan"],
    [87, 88, null, "severedTendon"],
    [89, 90, null, "tornMuscle"],
    [91, 92, "head", "disfigured"],
    [93, 94, "head", "brainDamage"],
    [95, 96, "head", "ringingEars"],
    [97, 97, "head", "blinded"],
    [98, 99, null, "lop"],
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
    const lasting = result.outcome.permanent === true || kind === RECOVERY_KIND.PERMANENT || kind === RECOVERY_KIND.CATASTROPHIC;
    assert.equal(lasting, roll >= 85, `permanence ordering at ${roll}`);
    assert.equal(result.location === "head" && lasting, (roll >= 91 && roll <= 97) || roll === 100, `permanent head injuries at ${roll}`);
    assert.equal(result.outcome.status === "destroyed", roll === 100, `Destroyed is reserved for death at ${roll}`);
    assert.equal(Boolean(result.outcome.fatal), roll === 100);
    assert.equal(result.outcome.save, undefined);
  }
});

test("the revised table retains 6% body pain and matches the updated condition totals", () => {
  const conditions = { ok: 0, wounded: 0, critical: 0, destroyed: 0 };
  let bodyPain = 0;
  for (let roll = 1; roll <= 100; roll++) {
    const { location, outcome } = getWoundResultForRoll(roll);
    conditions[outcome.status]++;
    if (location === "body" && outcome.key === "cripplingPain") bodyPain++;
    assert.equal(["brokenArm", "brokenLeg"].includes(outcome.key), false);
  }
  assert.equal(bodyPain, 6);
  assert.deepEqual(conditions, { ok: 40, wounded: 40, critical: 19, destroyed: 1 });
});

test("new permanent wounds skip retired fractures without renumbering saved losses", () => {
  for (const [location, steps] of [
    ["head", [3, 18, 12, 17, 11, 9, 10]],
    ["rightArm", [3, 11, 9]],
    ["leftArm", [3, 11, 9]],
    ["rightLeg", [3, 15, 14]],
    ["body", [3, 20, 19, 16, 21]]
  ]) {
    for (let index = 0; index < steps.length - 1; index++) {
      assert.equal(getNextWoundSeverityRoll(steps[index], location), steps[index + 1]);
      assert.equal(getPreviousWoundSeverityRoll(steps[index + 1], location), steps[index]);
    }
  }
  assert.equal(getWoundOutcome("head", 11).permanent, true);
  assert.equal(getWoundOutcome("rightArm", 11).permanent, true);
  assert.deepEqual(getWoundOutcome("rightArm", 11).changes, [["dex", -1]]);
  assert.equal(getNextWoundSeverityRoll(9, "rightArm"), 9);
  assert.equal(getNextWoundSeverityRoll(10, "rightArm"), 10);
  assert.equal(getPreviousWoundSeverityRoll(10, "rightArm"), 9);
});

test("finger loss is only in Lop and removed standalone results become Stubborn Bleed", () => {
  const counts = { armCritical: 0, bleeding: 0, lop: 0, directHandOrArmLoss: 0 };
  for (const row of WOUND_ROLL_TABLE) {
    const chance = row.max - row.min + 1;
    if (["rightArm", "leftArm"].includes(row.location) && row.outcome.status === "critical") counts.armCritical += chance;
    if (row.outcome.key === "stubbornBleed") counts.bleeding += chance;
    if (row.outcome.key === "lop") counts.lop += chance;
    if (["lostHand", "lostArm"].includes(row.outcome.key)) counts.directHandOrArmLoss += chance;
  }
  assert.deepEqual(counts, { armCritical: 0, bleeding: 2, lop: 2, directHandOrArmLoss: 0 });
  assert.equal(WOUND_ROLL_TABLE.some(row => ["lostTongue", "lostFoot"].includes(row.outcome.key)), false);
});

test("per-hand finger counts survive normalization without inventing counts for saved generic finger wounds", () => {
  const current = normalizeCurrentWoundData({
    version: 3,
    locations: {
      rightArm: { status: "critical", hits: 2, severityRoll: 11, resultKey: "lostFingers", fingersLost: 3, fingerLossRoll: 2 },
      leftArm: { status: "critical", hits: 1, severityRoll: 11, resultKey: "lostFingers" }
    }
  });
  assert.equal(current.locations.rightArm.fingersLost, 3);
  assert.equal(current.locations.rightArm.fingerLossRoll, 2);
  assert.equal(Object.hasOwn(current.locations.leftArm, "fingersLost"), false);
  assert.equal(Object.hasOwn(current.locations.leftArm, "fingerLossRoll"), false);
  assert.deepEqual(migrateLegacyWoundData(current).data, current);
  assert.equal(migrateLegacyWoundData(current).needsWrite, false);

  current.locations.rightArm.fingersLost = 4;
  const fullLoss = normalizeCurrentWoundData(current).locations.rightArm;
  assert.equal(fullLoss.resultKey, "lostHand");
  assert.equal(fullLoss.severityRoll, 9);
  assert.equal(fullLoss.status, "critical");
});

test("current head injuries survive normalization and migration", () => {
  for (const [severityRoll, resultKey] of [
    [3, "bellRung"], [7, "brokenJaw"], [18, "sandEverywhere"], [9, "blinded"], [10, "instantDeath"],
    [11, "ringingEars"], [12, "disfigured"], [13, "lostTongue"], [17, "brainDamage"]
  ]) {
    const current = normalizeCurrentWoundData({
      version: 3,
      locations: {
        head: {
          status: getWoundOutcome("head", severityRoll).status,
          hits: 1, severityRoll, resultKey,
          history: [{ id: "head-history", note: "Saved injury" }]
        }
      }
    });
    assert.equal(current.locations.head.severityRoll, severityRoll);
    assert.equal(current.locations.head.resultKey, resultKey);
    assert.deepEqual(normalizeCurrentWoundData(current), current);
    const migrated = migrateLegacyWoundData(current);
    assert.equal(migrated.needsWrite, false, resultKey);
    assert.deepEqual(migrated.data, current);
    assert.equal(getWoundOutcome("head", severityRoll).key, resultKey);
  }
});

test("retired head results migrate once to the revised injuries and preserve history", () => {
  for (const [resultKey, severityRoll, nextKey, nextRoll] of [
    ["lostNose", 12, "disfigured", 12], ["lostTeeth", 8, "disfigured", 12],
    ["earDamage", 11, "ringingEars", 11], ["lostEye", 9, "blinded", 9],
    [null, 8, "disfigured", 12]
  ]) {
    const current = normalizeCurrentWoundData({ version: 3, locations: {} });
    current.locations.head = {
      status: "critical", hits: 2, severityRoll, resultKey,
      history: [{ id: "old-head", note: "Original injury" }]
    };
    const migrated = migrateLegacyWoundData(current);
    assert.equal(migrated.needsWrite, true);
    assert.equal(migrated.data.locations.head.resultKey, nextKey);
    assert.equal(migrated.data.locations.head.severityRoll, nextRoll);
    assert.equal(migrated.data.locations.head.history[0].note, "Original injury");
    assert.equal(migrated.data.locations.head.hits, 2);
    assert.equal(migrateLegacyWoundData(migrated.data).needsWrite, false);
  }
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

test("saved arm and leg losses become Critical once while retaining all other wound data", () => {
  for (const [location, outcomeKey] of [
    ["rightArm", "lostArm"], ["leftArm", "lostArm"],
    ["rightLeg", "lostLeg"], ["leftLeg", "lostLeg"]
  ]) {
    for (const resultKey of [outcomeKey, null]) {
      const current = normalizeCurrentWoundData({
        version: 3,
        locations: {
          [location]: {
            status: "critical", hits: 3, severityRoll: 10, resultKey, durationValue: 5,
            history: [{ id: "limb-history", note: "Saved limb loss" }]
          }
        }
      });
      current.locations[location].status = "destroyed";
      const before = structuredClone(current);
      const migrated = migrateLegacyWoundData(current);
      assert.equal(migrated.needsWrite, true);
      assert.deepEqual(migrated.data.locations[location], { ...before.locations[location], status: "critical" });
      assert.deepEqual(normalizeCurrentWoundData(current), migrated.data);
      assert.deepEqual(current, before);
      assert.equal(migrateLegacyWoundData(migrated.data).needsWrite, false);
      assert.equal(classifyWoundRecovery(location, migrated.data.locations[location]).kind, RECOVERY_KIND.CATASTROPHIC);
    }
  }
});

test("limb reclassification preserves fatal head wounds and unidentified legacy records", () => {
  const current = normalizeCurrentWoundData({
    version: 3,
    locations: {
      head: { status: "destroyed", hits: 1, severityRoll: 10, resultKey: "instantDeath" },
      rightArm: { status: "destroyed", hits: 2, severityRoll: 0, resultKey: null, legacy: true },
      leftLeg: { status: "destroyed", hits: 2, severityRoll: 10, resultKey: "unknownLegacyInjury" }
    }
  });
  const migrated = migrateLegacyWoundData(current);
  assert.equal(migrated.needsWrite, false);
  assert.deepEqual(migrated.data, current);
  for (const location of ["head", "rightArm", "leftLeg"]) {
    assert.equal(migrated.data.locations[location].status, "destroyed");
  }
});

test("d100 rolls are bounded without changing stored severity codes", () => {
  assert.equal(getWoundResultForRoll(0).outcome.key, "scar");
  assert.equal(getWoundResultForRoll(101).outcome.key, "instantDeath");
  assert.equal(getWoundResultForRoll(98).outcome.key, "lop");
  assert.equal(getWoundResultForRoll(90).severityRoll, 14);
  assert.equal(getWoundResultForRoll(93).severityRoll, 17);
});

test("severity outcomes preserve the requested location consequences", () => {
  assert.equal(getWoundOutcome("head", 10).fatal, true);
  assert.equal(getWoundOutcome("body", 10).key, "internalOrganBleeding");
  assert.equal(getWoundOutcome("body", 10).save, undefined);
  assert.equal(getWoundOutcome("body", 10).bleeding, true);
  assert.equal(getWoundOutcome("body", 10).consequence, "Bleeding; -1 CON.");
  assert.deepEqual(getWoundOutcome("body", 10).changes, [["con", -1]]);
  assert.equal(getWoundOutcome("rightArm", 8).key, "brokenArm");
  assert.deepEqual(getWoundOutcome("rightArm", 9).changes, [["dex", -1], ["str", -1], ["con", -1]]);
  assert.equal(getWoundOutcome("leftLeg", 3).prone, undefined);
  assert.equal(getWoundOutcome("leftLeg", 3).consequence, "-1 CON.");
  assert.equal(getWoundOutcome("rightArm", 3).consequence, "-1 CON.");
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
