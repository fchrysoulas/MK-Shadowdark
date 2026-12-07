import test from "node:test";
import assert from "node:assert/strict";
import { woundFixture as fixture } from "./helpers/detailed-wounds-fixture.mjs";
import { deriveWoundFunctionalState } from "../scripts/detailed-wounds/functional-consequences-core.js";

test("a harmless scar increments its counter without changing injuries, timers, or penalties", async t => {
  const f = await fixture(t, { totals: [40], locations: { head: { status: "wounded", severityRoll: 3, resultKey: "bellRung", durationValue: 2 } } });
  const before = f.data();
  const writes = f.writes.length;
  const result = await f.wounds.rollRandom(f.actor);
  assert.equal(result.injury, null);
  assert.deepEqual(f.data(), before);
  assert.equal(f.writes.length, writes + 1);
  assert.equal(f.wounds.getScarCount(f.actor), 1);
  assert.equal(f.writes.at(-1).key, "scarCount");
  assert.deepEqual(f.formulas, ["1d100"]);
  assert.match(f.messages[0].flavor, /Just a Scar/);
  assert.match(f.messages[0].content, /class="dice-total">40</);
});

test("wound chat renders the configured system roll with its visible d100 total and native roll metadata", async t => {
  const f = await fixture(t, { totals: [79] });
  const BaseRoll = globalThis.Roll;
  class SystemRoll extends BaseRoll {}
  BaseRoll.create = formula => new SystemRoll(formula);
  const result = await f.wounds.rollRandom(f.actor);
  assert.ok(result.roll instanceof SystemRoll);
  assert.equal(f.messages.length, 1);
  assert.match(f.messages[0].content, /class="dice-total">79</);
  assert.match(f.messages[0].content, /class="dice-formula">1d100</);
  assert.match(f.messages[0].flavor, /Bell Rung/);
  assert.equal(f.messages[0].rolls[0], result.roll);
  assert.equal(f.messages[0].rollMode, "publicroll");
  assert.deepEqual(f.formulas, ["1d100", "1d4"]);
});

test("repeated rolls on the same location create independent injuries without severity escalation", async t => {
  const f = await fixture(t, { totals: [79, 79], rolls: [2, 4] });
  await Promise.all([f.wounds.rollRandom(f.actor), f.wounds.rollRandom(f.actor)]);
  assert.deepEqual(f.data().injuries.map(({ location, resultKey, durationValue }) => [location, resultKey, durationValue]), [["head", "bellRung", 2], ["head", "bellRung", 4]]);
  assert.notEqual(f.data().injuries[0].id, f.data().injuries[1].id);
  assert.equal(f.wounds.worsen, undefined);
  assert.equal(f.wounds.improve, undefined);
});

test("a new head wound does not replace a permanent eye injury or worsen it into death", async t => {
  const f = await fixture(t, { totals: [79], locations: { head: { status: "critical", severityRoll: 9, resultKey: "blinded" } } });
  await f.wounds.rollRandom(f.actor);
  assert.deepEqual(f.data().injuries.map(injury => injury.resultKey), ["blinded", "bellRung"]);
  assert.deepEqual(f.statuses, []);
});

for (const [total, location] of [
  [41, "rightArm"], [47, "leftArm"],
  ...[53, 54, 55, 56, 57, 58].map(total => [total, "body"]),
  [59, "rightLeg"], [65, "leftLeg"]
]) {
  test(`${total} adds ${location} Crippling Pain with only the CON penalty`, async t => {
    const f = await fixture(t, { totals: [total] });
    const { injury } = await f.wounds.rollRandom(f.actor);
    assert.equal(injury.location, location);
    assert.equal(injury.resultKey, "cripplingPain");
    assert.deepEqual(f.wounds.getPenaltyChanges(f.actor), [{ key: "system.abilities.con.value", value: "-1", mode: 2 }]);
    assert.deepEqual(f.formulas, ["1d100"]);
    assert.deepEqual(f.statuses, []);
    assert.equal(f.wounds.getOutcome(location, injury.severityRoll).consequence, "-1 CON.");
    assert.doesNotMatch(f.messages[0].flavor, /drop|prone/i);
    assert.doesNotMatch(f.wounds.renderList(f.actor), /drop|prone/i);
  });
}

for (const [total, location, resultKey, ability] of [
  [85, "body", "rupturedOrgan", "con"], [86, "body", "rupturedOrgan", "con"],
  [91, "head", "disfigured", "cha"], [92, "head", "disfigured", "cha"],
  [93, "head", "brainDamage", "int"], [94, "head", "brainDamage", "int"],
  [95, "head", "ringingEars", "wis"], [96, "head", "ringingEars", "wis"]
]) {
  test(`${total} retains its exact permanent result without a location counter`, async t => {
    const f = await fixture(t, { totals: [total] });
    const { injury } = await f.wounds.rollRandom(f.actor);
    assert.equal(injury.location, location);
    assert.equal(injury.resultKey, resultKey);
    assert.equal(injury.hits, undefined);
    assert.equal(injury.history, undefined);
    assert.deepEqual(f.wounds.getPenaltyChanges(f.actor), [{ key: `system.abilities.${ability}.value`, value: "-1", mode: 2 }]);
  });
}

for (const [total, resultKey, ability] of [[87, "severedTendon", "dex"], [88, "severedTendon", "dex"], [89, "tornMuscle", "str"], [90, "tornMuscle", "str"]]) {
  for (const [limbRoll, family, label] of [[1, "Leg", "Leg"], [2, "Arm", "Arm"], [3, "Leg", "Foot"], [4, "Arm", "Hand"]]) {
    for (const [side, prefix] of [[1, "right"], [2, "left"]]) {
      test(`${total} ${resultKey} limb roll ${limbRoll} selects the ${prefix} ${label} without amputation`, async t => {
        const f = await fixture(t, { totals: [total], rolls: [limbRoll, side] });
        const { injury } = await f.wounds.rollRandom(f.actor);
        assert.equal(injury.location, `${prefix}${family}`);
        assert.equal(injury.limbRoll, limbRoll);
        assert.equal(injury.resultKey, resultKey);
        assert.equal(injury.fingersLost, undefined);
        assert.equal(f.wounds.get(f.actor).injuries[0].limbRoll, limbRoll);
        assert.deepEqual(f.wounds.getPenaltyChanges(f.actor), [{ key: `system.abilities.${ability}.value`, value: "-1", mode: 2 }]);
        assert.deepEqual(f.formulas, ["1d100", "1d4", "1d2"]);
        assert.match(f.messages[0].flavor, new RegExp(`${prefix === "right" ? "Right" : "Left"} ${label}`));
        assert.match(f.messages[0].flavor, new RegExp(`Limb roll: ${limbRoll} \\(${label}\\)`));
        assert.match(f.wounds.renderList(f.actor), new RegExp(`<b>${prefix === "right" ? "Right" : "Left"} ${label}\\.</b>`));
        const state = deriveWoundFunctionalState(f.data());
        assert.equal(state.usableHands, 2);
        assert.equal(state.mobility.restricted, false);
      });
    }
  }
}

test("a tendon hand result uses the remaining hand without changing a saved muscle injury", async t => {
  const saved = { id: "muscle", location: "leftLeg", status: "critical", severityRoll: 14, resultKey: "tornMuscle" };
  const f = await fixture(t, { totals: [87], rolls: [4], data: { version: 4, injuries: [
    saved, { id: "missing", location: "rightArm", status: "critical", severityRoll: 9, resultKey: "lostHand" }
  ] } });
  await f.wounds.rollRandom(f.actor);
  assert.deepEqual(f.data().injuries[0], saved);
  assert.equal(f.data().injuries[2].location, "leftArm");
  assert.equal(f.data().injuries[2].limbRoll, 4);
  assert.deepEqual(f.formulas, ["1d100", "1d4"]);
});

test("muscle injury on absent feet is reported without rerolling or changing existing injuries", async t => {
  const f = await fixture(t, { totals: [89], rolls: [3], locations: {
    rightLeg: { status: "critical", severityRoll: 10, resultKey: "lostLeg" },
    leftLeg: { status: "critical", severityRoll: 9, resultKey: "lostFoot" }
  } });
  const before = f.data();
  await f.wounds.rollRandom(f.actor);
  assert.deepEqual(f.data(), before);
  assert.deepEqual(f.formulas, ["1d100", "1d4"]);
  assert.match(f.messages[0].flavor, /No eligible limb remains \(Limb roll 3\)/);
});

for (const total of [71, 76]) {
  test(`${total} records Shattered for GM gear resolution without applying an actor penalty or deleting equipment`, async t => {
    const f = await fixture(t, { totals: [total] });
    const gear = { id: "sword", name: "Sword", system: { equipped: true } };
    f.actor.items = [gear];
    f.actor.deleteEmbeddedDocuments = async () => assert.fail("Shattered must not choose and delete equipment automatically");
    await f.wounds.rollRandom(f.actor);
    assert.equal(f.injury("body").resultKey, "shattered");
    assert.equal(f.injury("body").status, "wounded");
    assert.deepEqual(f.actor.items, [gear]);
    assert.deepEqual(f.wounds.getPenaltyChanges(f.actor), []);
    assert.deepEqual(f.damage, []);
    assert.deepEqual(f.formulas, ["1d100"]);
    assert.match(f.messages[0].flavor, /One piece of gear you wield is destroyed/);
    assert.match(f.wounds.renderList(f.actor), /Shattered/);
  });
}

test("independent Lingering Wounds share one effect and removing one only removes its own penalty", async t => {
  const f = await fixture(t, { totals: [83, 84], rolls: [2, 4], hp: 7 });
  await f.wounds.rollRandom(f.actor);
  await f.wounds.rollRandom(f.actor);
  assert.equal(f.actor.effects.length, 1);
  assert.deepEqual(f.actor.effects[0].changes, [{ key: "system.attributes.hp.max", value: "-6", mode: 2 }]);
  const [first, second] = f.data().injuries;
  assert.deepEqual([first.maxHpPenalty, second.maxHpPenalty], [2, 4]);
  assert.deepEqual(f.formulas, ["1d100", "1d4", "1d100", "1d4"]);
  assert.match(f.messages[0].flavor, /temporarily reduced by 2/);
  assert.match(f.messages[1].flavor, /temporarily reduced by 4/);
  f.wounds.getPenaltyChanges(f.actor);
  await f.wounds.sync(f.actor);
  assert.deepEqual(f.formulas, ["1d100", "1d4", "1d100", "1d4"]);
  await f.wounds.remove(f.actor, first.id);
  assert.deepEqual(f.data().injuries, [second]);
  assert.deepEqual(f.actor.effects[0].changes, [{ key: "system.attributes.hp.max", value: "-4", mode: 2 }]);
  await f.wounds.remove(f.actor, second.id);
  assert.deepEqual(f.actor.effects, []);
  assert.deepEqual(f.actor.system.attributes.hp, { value: 7, max: 10 });
});

test("saved fixed Lingering Wounds keep their existing one-HP reduction as a removable condition", async t => {
  const f = await fixture(t, { migrationVersion: 10, data: { version: 4, injuries: [
    { id: "old-lingering", location: "body", status: "critical", severityRoll: 16, resultKey: "lingeringWound" }
  ] } });
  assert.equal(f.flags.detailedWounds.injuries[0].maxHpPenalty, 1);
  assert.deepEqual(f.wounds.getPenaltyChanges(f.actor), [{ key: "system.attributes.hp.max", value: "-1", mode: 2 }]);
  assert.deepEqual(f.formulas, []);
  assert.doesNotMatch(f.wounds.renderList(f.actor).match(/<ul class="mk-wounds-list">([\s\S]*?)<\/ul>/)[1], /permanently/);
  await f.wounds.remove(f.actor, "old-lingering");
  assert.deepEqual(f.actor.effects, []);
});

test("the UI is a plain list with location descriptions, no paperdoll, history, or severity controls", async t => {
  const f = await fixture(t, { totals: [79] });
  await f.wounds.rollRandom(f.actor);
  const html = f.wounds.renderList(f.actor);
  assert.match(html, /<ul class="mk-wounds-list">/);
  assert.match(html, /<b>Head\.<\/b>/);
  assert.match(html, /Bell Rung/);
  assert.match(html, /data-remove-injury=/);
  assert.doesNotMatch(html, /wound-location|mk-wounds-map|history|marker-|worsen|improve/);
  globalThis.game.user = { id: "player", isGM: false };
  assert.doesNotMatch(f.wounds.renderList(f.actor), /data-remove-injury=/);
});

test("NPCs, players, and disabled settings cannot create or remove injuries", async t => {
  const f = await fixture(t, { totals: [83] });
  await f.wounds.rollRandom(f.actor);
  const before = f.data();
  globalThis.game.user = { id: "player", isGM: false };
  assert.equal(await f.wounds.rollRandom(f.actor), null);
  assert.equal(await f.wounds.remove(f.actor, before.injuries[0].id), false);
  globalThis.game.user = { id: "gm", isGM: true };
  f.actor.type = "NPC";
  assert.equal(await f.wounds.rollRandom(f.actor), null);
  f.actor.type = "Player";
  globalThis.game.settings.get = () => false;
  assert.equal(await f.wounds.rollRandom(f.actor), null);
  assert.deepEqual(f.data(), before);
});

for (const [limb, resultKey, family] of [[1, "lostLeg", "Leg"], [2, "lostArm", "Arm"], [3, "lostFoot", "Leg"], [4, "lostFingers", "Arm"]]) {
  for (const [side, prefix] of [[1, "right"], [2, "left"]]) {
    test(`Lop ${limb} keeps ${prefix} ${family} in the description and its existing functional effect`, async t => {
      const f = await fixture(t, { totals: [98], rolls: [limb, side, 3] });
      const { injury } = await f.wounds.rollRandom(f.actor);
      assert.equal(injury.location, `${prefix}${family}`);
      assert.equal(injury.resultKey, resultKey);
      assert.equal(injury.status, "critical");
      assert.equal(f.wounds.getOutcome(injury.location, injury.severityRoll).bleeding, undefined);
      assert.doesNotMatch(f.messages[0].flavor, /bleed/i);
      assert.doesNotMatch(f.wounds.renderList(f.actor).match(/<ul class="mk-wounds-list">([\s\S]*?)<\/ul>/)[1], /bleed/i);
      if (limb <= 3) {
        assert.deepEqual(f.wounds.getPenaltyChanges(f.actor), [
          { key: "system.abilities.dex.value", value: "-1", mode: 2 },
          { key: "system.abilities.str.value", value: "-1", mode: 2 },
          { key: "system.abilities.con.value", value: "-1", mode: 2 }
        ]);
        assert.match(f.messages[0].flavor, /-1 CON/);
      } else {
        assert.deepEqual(f.wounds.getPenaltyChanges(f.actor), [{ key: "system.abilities.dex.value", value: "-1", mode: 2 }]);
      }
      const state = deriveWoundFunctionalState(f.data());
      assert.equal(state.usableHands, limb === 2 ? 1 : 2);
      assert.equal(state.mobility.restricted, limb === 1 || limb === 3);
    });
  }
}

test("Lop finger loss still accumulates on the same hand without replacing an unrelated arm injury", async t => {
  const f = await fixture(t, { totals: [98, 99], rolls: [4, 1, 2, 4, 1, 2], locations: { rightArm: { status: "wounded", severityRoll: 3, resultKey: "cripplingPain" } } });
  await f.wounds.rollRandom(f.actor);
  assert.equal(f.wounds.getPenaltyChanges(f.actor).find(change => change.key === "system.abilities.con.value").value, "-1");
  await f.wounds.rollRandom(f.actor);
  assert.deepEqual(f.data().injuries.map(injury => injury.resultKey), ["cripplingPain", "lostHand"]);
  assert.equal(f.wounds.getPenaltyChanges(f.actor).find(change => change.key === "system.abilities.con.value").value, "-2");
  assert.equal(f.data().injuries[1].fingersLost, 4);
  assert.equal(deriveWoundFunctionalState(f.data()).usableHands, 1);
});

test("Lop cannot restore an absent limb and arm loss subsumes hand loss without erasing pain", async t => {
  const f = await fixture(t, { totals: [98], rolls: [2], data: { version: 4, injuries: [
    { id: "arm", location: "leftArm", status: "critical", severityRoll: 10, resultKey: "lostArm" },
    { id: "hand", location: "rightArm", status: "critical", severityRoll: 9, resultKey: "lostHand" },
    { id: "pain", location: "rightArm", status: "wounded", severityRoll: 3, resultKey: "cripplingPain" }
  ] } });
  await f.wounds.rollRandom(f.actor);
  assert.deepEqual(f.data().injuries.map(injury => injury.resultKey), ["lostArm", "cripplingPain", "lostArm"]);
  assert.equal(deriveWoundFunctionalState(f.data()).usableHands, 0);
});

test("saved arm and leg losses refresh stale penalties without rerolls or changing the injuries", async t => {
  const data = { version: 4, injuries: [
    { id: "arm", location: "rightArm", status: "critical", severityRoll: 10, resultKey: "lostArm" },
    { id: "leg", location: "leftLeg", status: "critical", severityRoll: 10, resultKey: "lostLeg" }
  ] };
  const effect = {
    id: "existing-penalties", flags: { "mk-shadowdark": { woundPenalties: true } },
    changes: [
      { key: "system.abilities.dex.value", value: "-4", mode: 2 },
      { key: "system.abilities.str.value", value: "-4", mode: 2 }
    ],
    async update(changes) { Object.assign(this, changes); }
  };
  const f = await fixture(t, { data, migrationVersion: 11, effects: [effect] });
  assert.deepEqual(f.data(), data);
  assert.equal(f.actor.effects.length, 1);
  assert.equal(f.actor.effects[0].id, "existing-penalties");
  assert.deepEqual(effect.changes, [
    { key: "system.abilities.dex.value", value: "-2", mode: 2 },
    { key: "system.abilities.str.value", value: "-2", mode: 2 },
    { key: "system.abilities.con.value", value: "-2", mode: 2 }
  ]);
  assert.deepEqual(f.formulas, []);
  assert.deepEqual(f.statuses, []);
  assert.deepEqual(f.settingWrites, [{ key: "detailedWoundsMigrationVersion", value: 12 }]);
  const state = deriveWoundFunctionalState(f.data());
  assert.equal(state.usableHands, 1);
  assert.equal(state.mobility.cannotRun, true);
});

test("only 100 marks the new result as fatal", async t => {
  const f = await fixture(t, { totals: [100] });
  await f.wounds.rollRandom(f.actor);
  assert.equal(f.data().injuries[0].resultKey, "instantDeath");
  assert.deepEqual(f.statuses, ["dead"]);
});

test("the active GM migrates saved conditions once, retaining timers and amputations but dropping history", async t => {
  const f = await fixture(t, { migrationVersion: 8, locations: {
    head: { status: "wounded", severityRoll: 3, resultKey: "concussion", durationValue: 2, history: [{ note: "old note" }] },
    rightArm: { status: "critical", severityRoll: 9, resultKey: "lostHand" }
  } });
  assert.equal(f.flags.detailedWounds.version, 4);
  assert.equal(f.flags.detailedWounds.locations, undefined);
  assert.equal(f.data().injuries.length, 2);
  assert.equal(f.injury("head").durationValue, 2);
  assert.equal(f.injury("head").resultKey, "bellRung");
  assert.equal(f.injury("head").status, "wounded");
  assert.equal(f.injury("rightArm").resultKey, "lostHand");
  assert.equal(f.injury("head").history, undefined);
  const writes = f.writes.length;
  await f.wounds.migrateLegacyData();
  assert.equal(f.writes.length, writes);
});
