import test from "node:test";
import assert from "node:assert/strict";
import { woundFixture } from "./helpers/detailed-wounds-fixture.mjs";

async function fixture(t, options = {}) {
  return woundFixture(t, { ...options, totals: [options.total ?? 77] });
}

test("Stubborn Bleed rolls a duration, damages once per completed round, and includes its final round", async t => {
  const f = await fixture(t);
  await f.wounds.rollRandom(f.actor);
  assert.equal(f.injury("body").durationValue, 2);
  assert.equal(f.injury("body").roundProcessed, 1);
  assert.deepEqual(f.damage, []);
  f.combat.round = 2;
  await f.recovery.handleCombatUpdate(f.combat, { round: 2 });
  assert.deepEqual(f.damage, [3]);
  assert.equal(f.actor.system.attributes.hp.value, 7);
  assert.equal(f.injury("body").durationValue, 1);
  await f.recovery.handleCombatUpdate(f.combat, { round: 2 });
  await f.recovery.advanceCombatRecovery(f.combat, 1, 1);
  assert.deepEqual(f.damage, [3]);
  f.combat.round = 3;
  await f.recovery.handleCombatUpdate(f.combat, { round: 3 });
  assert.deepEqual(f.damage, [3, 1]);
  assert.equal(f.actor.system.attributes.hp.value, 6);
  assert.equal(f.injury("body"), undefined);
  f.combat.round = 4;
  await f.recovery.handleCombatUpdate(f.combat, { round: 4 });
  assert.deepEqual(f.damage, [3, 1]);
  assert.equal(f.contexts.length, 2);
  assert.equal(f.contexts[0].critical, false);
  assert.notEqual(f.contexts[0].dedupeKey, f.contexts[1].dedupeKey);
  assert.equal(f.messages.length, 3);
});

test("jumping several rounds rolls damage only for the remaining bleed rounds", async t => {
  const f = await fixture(t, {
    locations: { body: { status: "critical", hits: 1, severityRoll: 19, resultKey: "stubbornBleed", durationValue: 2, roundCombatId: "battle", roundProcessed: 1 } },
    rolls: [4, 4], hp: 5
  });
  f.combat.round = 6;
  await f.recovery.handleCombatUpdate(f.combat, { round: 6 });
  assert.deepEqual(f.damage, [4, 4]);
  assert.equal(f.actor.system.attributes.hp.value, 0);
  assert.equal(f.injury("body"), undefined);
});

test("Sand Everywhere owns temporary blindness and leaves another source of blindness intact", async t => {
  const thirdParty = { name: "Other blindness", statuses: ["blind"], flags: {} };
  const f = await fixture(t, { total: 81, rolls: [2], effects: [thirdParty] });
  await f.wounds.rollRandom(f.actor);
  assert.equal(f.injury("head").resultKey, "sandEverywhere");
  assert.deepEqual(f.wounds.getStatusEffects(f.actor), ["blind"]);
  assert.equal(f.actor.effects.length, 2);
  assert.deepEqual(f.actor.effects[1].statuses, ["blind"]);
  assert.deepEqual(f.actor.effects[1].changes, []);
  f.combat.round = 2;
  await f.recovery.handleCombatUpdate(f.combat, { round: 2 });
  assert.equal(f.actor.effects.length, 2);
  f.combat.round = 3;
  await f.recovery.handleCombatUpdate(f.combat, { round: 3 });
  assert.deepEqual(f.actor.effects, [thirdParty]);
  assert.deepEqual(f.wounds.getStatusEffects(f.actor), []);
});

test("expiring temporary blindness preserves the consolidated permanent ability penalty", async t => {
  const f = await fixture(t, { total: 82, rolls: [1], locations: {
    rightLeg: { status: "critical", hits: 1, severityRoll: 15, resultKey: "severedTendon" }
  } });
  await f.wounds.rollRandom(f.actor);
  assert.equal(f.actor.effects.length, 1);
  assert.deepEqual(f.actor.effects[0].statuses, ["blind"]);
  f.combat.round = 2;
  await f.recovery.handleCombatUpdate(f.combat, { round: 2 });
  assert.equal(f.actor.effects.length, 1);
  assert.deepEqual(f.actor.effects[0].statuses, []);
  assert.deepEqual(f.actor.effects[0].changes.map(({ key, value }) => [key, value]), [["system.abilities.dex.value", "-1"]]);
});

test("Bell Rung expires without adding an unstated ability penalty or blindness", async t => {
  const f = await fixture(t, { total: 80, rolls: [1] });
  await f.wounds.rollRandom(f.actor);
  assert.equal(f.injury("head").resultKey, "bellRung");
  assert.deepEqual(f.actor.effects, []);
  assert.deepEqual(f.wounds.getPenaltyChanges(f.actor), []);
  f.combat.round = 2;
  await f.recovery.handleCombatUpdate(f.combat, { round: 2 });
  assert.equal(f.injury("head"), undefined);
  assert.deepEqual(f.damage, []);
});

test("combat start, duplicate actors, secondary GMs, and players cannot produce extra bleed ticks", async t => {
  const f = await fixture(t, { rolls: [2, 3] });
  await f.wounds.rollRandom(f.actor);
  f.combat.round = 0;
  f.recovery.initializeCombatRound(f.combat);
  f.combat.round = 1;
  await f.recovery.handleCombatUpdate(f.combat, { round: 1 });
  assert.deepEqual(f.damage, []);
  globalThis.game.user = { id: "secondary", isGM: true };
  globalThis.game.users.push({ id: "secondary", isGM: true, active: true });
  f.combat.round = 2;
  await f.recovery.handleCombatUpdate(f.combat, { round: 2 });
  await f.recovery.advanceActorRecovery(f.actor, { rounds: 1 });
  assert.deepEqual(f.damage, []);
  globalThis.game.user = { id: "player", isGM: false };
  await f.recovery.advanceActorRecovery(f.actor, { rounds: 1 });
  assert.deepEqual(f.damage, []);
  globalThis.game.user = { id: "secondary", isGM: true };
  globalThis.game.users[0].active = false;
  f.combat.round = 3;
  await f.recovery.handleCombatUpdate(f.combat, { round: 3 });
  assert.deepEqual(f.damage, [3]);
  assert.equal(f.injury("body").durationValue, 1);
});

test("a failed native call after HP changes is recovered without replaying damage", async t => {
  const f = await fixture(t, { rolls: [2, 3] });
  await f.wounds.rollRandom(f.actor);
  const nativeDamage = f.actor.applyDamage.bind(f.actor);
  f.actor.applyDamage = async amount => { await nativeDamage(amount); throw new Error("after-HP failure"); };
  await assert.rejects(f.recovery.advanceActorRecovery(f.actor, { rounds: 1, combatId: "battle", fromRound: 1 }), /after-HP failure/);
  assert.equal(f.actor.system.attributes.hp.value, 7);
  assert.equal(f.injury("body").pendingBleed.attempted, true);
  f.actor.applyDamage = nativeDamage;
  await f.recovery.advanceActorRecovery(f.actor, { rounds: 1, combatId: "battle", fromRound: 1 });
  assert.deepEqual(f.damage, [3]);
  assert.equal(f.injury("body").durationValue, 1);
  assert.equal(Object.hasOwn(f.injury("body"), "pendingBleed"), false);
});

test("a native call returning before its HP update is awaited without another damage call", async t => {
  const f = await fixture(t, { rolls: [1, 2] });
  await f.wounds.rollRandom(f.actor);
  f.actor.applyDamage = async amount => {
    f.damage.push(amount);
    setTimeout(() => { f.actor.system.attributes.hp.value -= amount; }, 5);
  };
  await f.recovery.advanceActorRecovery(f.actor, { rounds: 1 });
  assert.deepEqual(f.damage, [2]);
  assert.equal(f.actor.system.attributes.hp.value, 8);
  assert.equal(f.injury("body"), undefined);
});

test("reload recovery confirms an already-applied pending tick without another damage roll", async t => {
  const f = await fixture(t, { hp: 7, locations: {
    body: {
      status: "critical", hits: 1, severityRoll: 19, resultKey: "stubbornBleed", durationValue: 2,
      roundCombatId: "battle", roundProcessed: 1,
      pendingBleed: {
        id: "pending-round-2", beforeHp: 10, afterHp: 7, amount: 3,
        durationBefore: 2, attempted: true, combatId: "battle", round: 2
      }
    }
  } });
  await f.recovery.advanceActorRecovery(f.actor);
  assert.deepEqual(f.damage, []);
  assert.deepEqual(f.formulas, []);
  assert.equal(f.injury("body").durationValue, 1);
  assert.equal(f.injury("body").roundProcessed, 2);
  assert.equal(Object.hasOwn(f.injury("body"), "pendingBleed"), false);
});

test("an uncertain native failure is retained for review and cannot replay HP loss", async t => {
  const f = await fixture(t, { rolls: [1, 3] });
  await f.wounds.rollRandom(f.actor);
  let attempts = 0;
  f.actor.applyDamage = async () => { attempts += 1; throw new Error("native failure"); };
  await assert.rejects(f.recovery.advanceActorRecovery(f.actor, { rounds: 1 }), /native failure/);
  await assert.rejects(f.recovery.advanceActorRecovery(f.actor, { rounds: 1 }), /GM review/);
  assert.equal(attempts, 1);
  assert.equal(f.actor.system.attributes.hp.value, 10);
  assert.equal(f.injury("body").pendingBleed.attempted, true);
});

test("authority is rechecked after the damage die resolves, before HP or flag changes", async t => {
  const f = await fixture(t, { rolls: [2, 3] });
  await f.wounds.rollRandom(f.actor);
  const writes = f.writes.length;
  const evaluate = globalThis.Roll.prototype.evaluate;
  globalThis.Roll.prototype.evaluate = async function () {
    const result = await evaluate.call(this);
    globalThis.game.user = { id: "player", isGM: false };
    return result;
  };
  await assert.rejects(f.recovery.advanceActorRecovery(f.actor, { rounds: 1 }), /authority changed/);
  assert.equal(f.writes.length, writes);
  assert.deepEqual(f.damage, []);
});

test("owned-character rest recovery remains usable by players without advancing round damage", async t => {
  const f = await fixture(t, { locations: {
    rightArm: { status: "wounded", hits: 1, severityRoll: 7, resultKey: "brokenArm", durationValue: 2 }
  } });
  globalThis.game.user = { id: "player", isGM: false };
  const result = await f.recovery.advanceActorRecovery(f.actor, { restDays: 1 });
  assert.equal(result.changed, true);
  assert.equal(f.injury("rightArm").durationValue, 1);
  assert.deepEqual(f.damage, []);
});

test("two body bleeds tick independently and use distinct damage claims", async t => {
  const injury = (id, durationValue) => ({ id, location: "body", status: "critical", severityRoll: 19, resultKey: "stubbornBleed", durationValue, roundCombatId: "battle", roundProcessed: 1 });
  const f = await fixture(t, { data: { version: 4, injuries: [injury("short", 1), injury("long", 2)] }, rolls: [2, 3, 1] });
  f.combat.round = 2;
  await f.recovery.handleCombatUpdate(f.combat, { round: 2 });
  assert.deepEqual(f.damage, [2, 3]);
  assert.equal(f.data().injuries.length, 1);
  assert.equal(f.data().injuries[0].id, "long");
  assert.notEqual(f.contexts[0].dedupeKey, f.contexts[1].dedupeKey);
  f.combat.round = 3;
  await f.recovery.handleCombatUpdate(f.combat, { round: 3 });
  assert.deepEqual(f.damage, [2, 3, 1]);
  assert.deepEqual(f.data().injuries, []);
});

test("blindness remains until the last independent Sand Everywhere injury expires", async t => {
  const injury = (id, durationValue) => ({ id, location: "head", status: "wounded", severityRoll: 18, resultKey: "sandEverywhere", durationValue });
  const f = await fixture(t, { data: { version: 4, injuries: [injury("short", 1), injury("long", 2)] } });
  await f.wounds.sync(f.actor);
  await f.recovery.advanceActorRecovery(f.actor, { rounds: 1 });
  assert.equal(f.data().injuries.length, 1);
  assert.deepEqual(f.wounds.getStatusEffects(f.actor), ["blind"]);
  await f.recovery.advanceActorRecovery(f.actor, { rounds: 1 });
  assert.deepEqual(f.wounds.getStatusEffects(f.actor), []);
  assert.deepEqual(f.actor.effects, []);
});

test("legacy bleed and broken-jaw records are not given new damage or temporary blindness", async t => {
  const f = await fixture(t, { locations: {
    body: { status: "critical", hits: 1, severityRoll: 9, resultKey: "internalOrganBleeding" },
    head: { status: "wounded", hits: 1, severityRoll: 7, resultKey: "brokenJaw", durationValue: 5 }
  } });
  await f.recovery.advanceActorRecovery(f.actor, { rounds: 4 });
  assert.deepEqual(f.damage, []);
  assert.deepEqual(f.wounds.getStatusEffects(f.actor), []);
  assert.equal(f.injury("head").durationValue, 5);
});
