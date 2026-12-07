import test from "node:test";
import assert from "node:assert/strict";
import { normalizeInjuryListData } from "../scripts/detailed-wounds/injury-list-core.js";
import { advanceWoundRecovery, planRecoveryRounds } from "../scripts/detailed-wounds/recovery-core.js";
import { deriveWoundFunctionalState } from "../scripts/detailed-wounds/functional-consequences-core.js";
import { woundsSummary } from "../scripts/group-sheet/member-status.js";

const bell = (id, durationValue) => ({ id, location: "head", status: "wounded", severityRoll: 3, resultKey: "bellRung", durationValue });

test("list normalization preserves independent same-location entries and stable IDs without counters or history", () => {
  const raw = { version: 4, injuries: [{ ...bell("first", 2), hits: 9, history: [{ note: "old" }] }, bell("second", 4)] };
  const data = normalizeInjuryListData(raw);
  assert.equal(data.injuries.length, 2);
  assert.equal(data.locations, undefined);
  assert.equal(data.injuries[0].history, undefined);
  assert.equal(data.injuries[0].hits, undefined);
  assert.deepEqual(normalizeInjuryListData(data), data);
  assert.equal(raw.injuries[0].hits, 9);
});

test("v3 migration converts only active records and preserves timers, finger counts, and pending HP claims", () => {
  const pendingBleed = { id: "pending", beforeHp: 10, afterHp: 7, amount: 3, durationBefore: 2, attempted: true, combatId: "battle", round: 2 };
  const data = normalizeInjuryListData({ version: 3, locations: {
    head: { status: "wounded", severityRoll: 3, resultKey: "concussion", durationValue: 2 },
    rightArm: { status: "critical", severityRoll: 11, resultKey: "lostFingers", fingersLost: 3 },
    body: { status: "critical", severityRoll: 19, resultKey: "stubbornBleed", durationValue: 2, pendingBleed },
    leftArm: { status: "ok", severityRoll: 0, hits: 0, resultKey: null, history: [{ note: "healed" }] }
  } });
  assert.equal(data.version, 4);
  assert.deepEqual(data.injuries.map(injury => injury.resultKey), ["bellRung", "lostFingers", "stubbornBleed"]);
  assert.equal(data.injuries[0].durationValue, 2);
  assert.equal(data.injuries[1].fingersLost, 3);
  assert.deepEqual(data.injuries[2].pendingBleed, pendingBleed);
  assert.deepEqual(normalizeInjuryListData(data), data);
});

test("list recovery removes only expired injuries, keeping other timers at that same location", () => {
  const original = { version: 4, injuries: [bell("short", 1), bell("long", 3)] };
  const first = advanceWoundRecovery(original, { rounds: 1 });
  assert.deepEqual(first.data.injuries, [bell("long", 2)]);
  assert.equal(first.transitions[0].injuryId, "short");
  assert.equal(first.transitions[0].recovered, true);
  assert.equal(first.transitions[1].recovered, false);
  assert.deepEqual(original.injuries, [bell("short", 1), bell("long", 3)]);
});

test("round planning respects each injury's anchor even with two injuries on one location", () => {
  const data = { version: 4, injuries: [
    { ...bell("a", 2), roundCombatId: "battle", roundProcessed: 1 },
    { ...bell("b", 2), roundCombatId: "battle", roundProcessed: 3 }
  ] };
  assert.deepEqual(planRecoveryRounds(data, { rounds: 4, combatId: "battle", fromRound: 1 }), [2, 3, 4, 5]);
});

test("limb restrictions count missing sides once rather than counting injury entries", () => {
  const data = { version: 4, injuries: [
    { id: "hand", location: "rightArm", status: "critical", severityRoll: 9, resultKey: "lostHand" },
    { id: "arm", location: "rightArm", status: "critical", severityRoll: 10, resultKey: "lostArm" },
    { id: "foot", location: "leftLeg", status: "critical", severityRoll: 9, resultKey: "lostFoot" },
    { id: "leg", location: "leftLeg", status: "critical", severityRoll: 10, resultKey: "lostLeg" }
  ] };
  const state = deriveWoundFunctionalState(data);
  assert.equal(state.usableHands, 1);
  assert.equal(state.upperLimbLosses.length, 1);
  assert.equal(state.mobility.lowerLimbLosses.length, 1);
  assert.equal(state.mobility.severity, "severe");
});

test("Group Sheet summaries count every independent list injury instead of one per location", () => {
  const data = { version: 4, injuries: [bell("a", 2), bell("b", 4), { id: "c", location: "body", status: "critical", resultKey: "lingeringWound", severityRoll: 16 }] };
  const summary = woundsSummary({ getFlag: () => data });
  assert.equal(summary.total, 3);
  assert.equal(summary.wound, 2);
  assert.equal(summary.critical, 1);
  assert.deepEqual(summary.entries.map(entry => entry.locationId), ["head", "head", "body"]);
});
