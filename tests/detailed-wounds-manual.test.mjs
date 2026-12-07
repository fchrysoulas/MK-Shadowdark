import test from "node:test";
import assert from "node:assert/strict";
import { woundFixture as fixture } from "./helpers/detailed-wounds-fixture.mjs";
import { deriveWoundFunctionalState } from "../scripts/detailed-wounds/functional-consequences-core.js";

test("GM manual selection adds an enduring wound without a random d100 roll or a scar", async t => {
  const f = await fixture(t);
  const injury = await f.wounds.add(f.actor, "rupturedOrgan", { location: "body" });
  assert.equal(injury.resultKey, "rupturedOrgan");
  assert.equal(injury.manual, true);
  assert.equal(f.wounds.get(f.actor).injuries[0].manual, true);
  assert.deepEqual(f.wounds.getPenaltyChanges(f.actor), [{ key: "system.abilities.con.value", value: "-1", mode: 2 }]);
  assert.deepEqual(f.formulas, []);
  assert.equal(f.wounds.getScarCount(f.actor), 0);
  assert.equal(f.messages.length, 0);
});

test("manual tendon and muscle choices retain exact hand/foot descriptions without random location rolls", async t => {
  const f = await fixture(t);
  await f.wounds.add(f.actor, "severedTendon", { location: "leftArm", limbRoll: 4 });
  await f.wounds.add(f.actor, "tornMuscle", { location: "rightLeg", limbRoll: 3 });
  const html = f.wounds.renderList(f.actor);
  assert.match(html, /<b>Left Hand\.<\/b>/);
  assert.match(html, /<b>Right Foot\.<\/b>/);
  assert.doesNotMatch(html, /Limb roll:/);
  assert.deepEqual(f.formulas, []);
  assert.equal(deriveWoundFunctionalState(f.data()).usableHands, 2);
  assert.equal(deriveWoundFunctionalState(f.data()).mobility.restricted, false);
});

test("manual temporary wounds roll only their required magnitude or duration", async t => {
  const f = await fixture(t, { rolls: [4, 2] });
  const lingering = await f.wounds.add(f.actor, "lingeringWound", { location: "body" });
  const bell = await f.wounds.add(f.actor, "bellRung", { location: "head" });
  assert.equal(lingering.maxHpPenalty, 4);
  assert.equal(bell.durationValue, 2);
  assert.deepEqual(f.formulas, ["1d4", "1d4"]);
  assert.equal(f.wounds.getScarCount(f.actor), 0);
});

test("manual finger losses remain partial until four and impose CON only on full hand loss", async t => {
  const f = await fixture(t);
  await f.wounds.add(f.actor, "lostFingers", { location: "rightArm", limbRoll: 4, fingersLost: 2 });
  assert.deepEqual(f.wounds.getPenaltyChanges(f.actor), [{ key: "system.abilities.dex.value", value: "-1", mode: 2 }]);
  await f.wounds.add(f.actor, "lostFingers", { location: "rightArm", limbRoll: 4, fingersLost: 2 });
  assert.equal(f.data().injuries.length, 1);
  assert.equal(f.data().injuries[0].resultKey, "lostHand");
  assert.equal(f.data().injuries[0].fingersLost, 4);
  assert.equal(f.wounds.getPenaltyChanges(f.actor).find(change => change.key === "system.abilities.con.value").value, "-1");
  assert.equal(deriveWoundFunctionalState(f.data()).usableHands, 1);
  assert.deepEqual(f.formulas, []);
});

test("manual amputation choices exclude absent limbs and subsume child losses without double penalties", async t => {
  const f = await fixture(t);
  await f.wounds.add(f.actor, "lostFoot", { location: "leftLeg", limbRoll: 3 });
  await f.wounds.add(f.actor, "lostLeg", { location: "leftLeg", limbRoll: 1 });
  assert.deepEqual(f.data().injuries.map(injury => injury.resultKey), ["lostLeg"]);
  assert.equal(f.wounds.getPenaltyChanges(f.actor).find(change => change.key === "system.abilities.con.value").value, "-1");
  assert.equal(await f.wounds.add(f.actor, "lostFoot", { location: "leftLeg", limbRoll: 3 }), null);
  assert.equal(await f.wounds.add(f.actor, "lostLeg", { location: "leftLeg", limbRoll: 1 }), null);
  assert.equal(await f.wounds.add(f.actor, "severedTendon", { location: "leftLeg", limbRoll: 3 }), null);
});

test("manual choices reject invalid results, locations and finger counts without mutations", async t => {
  const f = await fixture(t);
  const writes = f.writes.length;
  for (const key of ["scar", "lop", "instantDeath", "not-a-wound"]) assert.equal(await f.wounds.add(f.actor, key), null);
  assert.equal(await f.wounds.add(f.actor, "rupturedOrgan", { location: "head" }), null);
  assert.equal(await f.wounds.add(f.actor, "lostFingers", { location: "rightArm", limbRoll: 4, fingersLost: 5 }), null);
  assert.equal(await f.wounds.add(f.actor, "tornMuscle", { location: "rightArm", limbRoll: 3 }), null);
  assert.deepEqual(f.data().injuries, []);
  assert.equal(f.writes.length, writes);
});

test("scar results increment one counter per character, without creating an injury or changing another character", async t => {
  const f = await fixture(t, { totals: [40, 40] });
  await Promise.all([f.wounds.rollRandom(f.actor), f.wounds.rollRandom(f.actor)]);
  assert.equal(f.wounds.getScarCount(f.actor), 2);
  assert.equal(f.flags.scarCount, 2);
  assert.deepEqual(f.data().injuries, []);
  assert.equal(f.wounds.getScarCount({ documentName: "Actor", type: "Player", getFlag: () => undefined }), 0);
  assert.equal(f.messages.length, 2);
});

test("GM can edit and reset the scar counter without changing any wounds or HP", async t => {
  const f = await fixture(t);
  await f.wounds.add(f.actor, "rupturedOrgan", { location: "body" });
  const before = f.data();
  assert.equal(await f.wounds.setScarCount(f.actor, 8), true);
  assert.equal(f.wounds.getScarCount(f.actor), 8);
  assert.equal(await f.wounds.setScarCount(f.actor, 0), true);
  assert.equal(f.wounds.getScarCount(f.actor), 0);
  for (const count of [-1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, "3"]) assert.equal(await f.wounds.setScarCount(f.actor, count), false);
  assert.deepEqual(f.data(), before);
  assert.deepEqual(f.actor.system.attributes.hp, { value: 10, max: 10 });
});

test("the sheet box shows Scars before Wounds with counts only; players can inspect but cannot edit", async t => {
  const f = await fixture(t);
  await f.wounds.setScarCount(f.actor, 3);
  await f.wounds.add(f.actor, "rupturedOrgan", { location: "body" });
  const summary = f.wounds.renderSummary(f.actor);
  assert.match(summary, /data-count="scars">3</);
  assert.match(summary, /data-count="wounds">1</);
  assert.ok(summary.indexOf('data-count="scars"') < summary.indexOf('data-count="wounds"'));
  assert.doesNotMatch(summary, /Ruptured Organ|permanently|data-remove-injury/);
  assert.match(f.wounds.renderList(f.actor), /data-manual-wound/);
  assert.match(f.wounds.renderList(f.actor), /data-scar-count/);
  globalThis.game.user = { id: "player", isGM: false };
  const playerHtml = f.wounds.renderList(f.actor);
  assert.match(playerHtml, /Scars: <strong>3</);
  assert.match(playerHtml, /Ruptured Organ/);
  assert.doesNotMatch(playerHtml, /data-manual-wound|data-scar-count|data-remove-injury/);
  assert.equal(await f.wounds.add(f.actor, "rupturedOrgan"), null);
  assert.equal(await f.wounds.setScarCount(f.actor, 99), false);
  assert.equal(await f.wounds.remove(f.actor, f.data().injuries[0].id), false);
  assert.equal(f.wounds.getScarCount(f.actor), 3);
  assert.equal(f.data().injuries.length, 1);
});

test("NPCs and disabled features cannot add wounds or alter scar counters", async t => {
  const f = await fixture(t);
  f.actor.type = "NPC";
  assert.equal(await f.wounds.add(f.actor, "rupturedOrgan"), null);
  assert.equal(await f.wounds.setScarCount(f.actor, 4), null);
  f.actor.type = "Player";
  globalThis.game.settings.get = () => false;
  assert.equal(await f.wounds.add(f.actor, "rupturedOrgan"), null);
  assert.equal(await f.wounds.setScarCount(f.actor, 4), false);
  assert.equal(f.wounds.getScarCount(f.actor), 0);
});
