import test from "node:test";
import assert from "node:assert/strict";
import { woundFixture as fixture } from "./helpers/detailed-wounds-fixture.mjs";

async function until(predicate) {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (predicate()) return;
    await new Promise(resolve => setTimeout(resolve, 2));
  }
  assert.fail("Expected asynchronous scar-prompt state was not reached");
}

test("positive HP dropping to zero prompts the active GM and confirmation rolls once", async t => {
  const f = await fixture(t, { trigger: true, totals: [53] });
  await f.hpUpdate(0);
  assert.equal(f.dialogs.length, 1);
  assert.match(f.dialogs[0].content, /Hero.*reached 0 HP/);
  assert.equal(f.data().injuries[0].resultKey, "cripplingPain");
  assert.equal(f.flags.scarPrompt.state, "rolled");
  assert.match(f.messages[0].content, /class="dice-total">53</);
  await f.hpUpdate(0);
  await f.emit("updateActor", f.actor, { flags: { "mk-shadowdark": { anything: true } } });
  assert.equal(f.dialogs.length, 1);
  assert.deepEqual(f.formulas, ["1d100"]);
});

test("cancelling or closing the prompt does not roll or reopen while HP stays zero", async t => {
  const f = await fixture(t, { trigger: true, confirmations: [false] });
  await f.hpUpdate(0, true);
  await f.hpUpdate(0, true);
  assert.equal(f.dialogs.length, 1);
  assert.deepEqual(f.formulas, []);
  assert.deepEqual(f.data().injuries, []);
  assert.equal(f.flags.scarPrompt.state, "dismissed");
});

test("healing and a later drop to zero rearm the prompt", async t => {
  const f = await fixture(t, { trigger: true, confirmations: [false, true], totals: [40] });
  await f.hpUpdate(0);
  const firstDrop = f.flags.scarPrompt.id;
  await f.hpUpdate(5);
  await f.hpUpdate(0);
  assert.equal(f.dialogs.length, 2);
  assert.notEqual(f.flags.scarPrompt.id, firstDrop);
  assert.equal(f.flags.scarPrompt.state, "rolled");
  assert.equal(f.messages.length, 1);
});

test("characters already at zero on reload do not receive a retroactive prompt", async t => {
  const f = await fixture(t, { trigger: true, hp: 0 });
  await f.hpUpdate(0);
  assert.equal(f.dialogs.length, 0);
  assert.deepEqual(f.formulas, []);
});

test("secondary GMs and players observe HP without producing automatic rolls", async t => {
  const f = await fixture(t, { trigger: true, totals: [40] });
  globalThis.game.users.push({ id: "secondary", isGM: true, active: true });
  globalThis.game.user = { id: "secondary", isGM: true };
  await f.hpUpdate(0);
  globalThis.game.user = { id: "player", isGM: false };
  await f.hpUpdate(3);
  await f.hpUpdate(0);
  assert.equal(f.dialogs.length, 0);
  globalThis.game.user = { id: "gm", isGM: true };
  await f.hpUpdate(3);
  await f.hpUpdate(0);
  assert.equal(f.dialogs.length, 1);
});

test("disabled Detailed Wounds and NPC HP updates never prompt", async t => {
  const f = await fixture(t, { trigger: true, enabled: false });
  await f.hpUpdate(0);
  assert.equal(f.dialogs.length, 0);
  globalThis.game.settings.get = () => true;
  f.actor.type = "NPC";
  await f.hpUpdate(4);
  await f.hpUpdate(0);
  assert.equal(f.dialogs.length, 0);
});

test("token delta HP drops use the changed token actor and duplicate actor hooks do not prompt twice", async t => {
  const f = await fixture(t, { trigger: true, totals: [40] });
  f.actor.uuid = "Scene.map.Token.hero.Actor.hero";
  const token = { actor: f.actor, actorLink: false };
  const change = { delta: { system: { attributes: { hp: { value: 0 } } } } };
  const options = {};
  await f.emit("preUpdateToken", token, change, options);
  f.actor.system.attributes.hp.value = 0;
  await f.emit("updateToken", token, change, options);
  await f.emit("updateActor", f.actor, { "system.attributes.hp.value": 0 }, options);
  assert.equal(f.dialogs.length, 1);
  assert.equal(f.messages.length, 1);
});

test("healing while the dialog is open invalidates its old confirmation", async t => {
  let answer;
  const f = await fixture(t, { trigger: true, confirmations: [() => new Promise(resolve => { answer = resolve; })] });
  const pending = f.hpUpdate(0);
  await until(() => f.dialogs.length === 1);
  await f.hpUpdate(3);
  answer(true);
  await pending;
  assert.deepEqual(f.formulas, []);
  assert.deepEqual(f.data().injuries, []);
});

test("a replacement downing invalidates an older dialog without losing the new prompt", async t => {
  let oldAnswer;
  const f = await fixture(t, { trigger: true, totals: [40], confirmations: [() => new Promise(resolve => { oldAnswer = resolve; }), true] });
  const oldPrompt = f.hpUpdate(0);
  await until(() => f.dialogs.length === 1);
  await f.hpUpdate(2);
  await f.hpUpdate(0);
  oldAnswer(true);
  await oldPrompt;
  assert.equal(f.dialogs.length, 2);
  assert.deepEqual(f.formulas, ["1d100"]);
});

test("losing GM authority during confirmation prevents the automatic scar roll", async t => {
  const f = await fixture(t, { trigger: true, confirmations: [() => {
    globalThis.game.users.unshift({ id: "a-gm", active: true, isGM: true });
    return true;
  }] });
  await f.hpUpdate(0);
  assert.deepEqual(f.formulas, []);
  assert.deepEqual(f.data().injuries, []);
});

test("losing authority during the die roll prevents its injury write", async t => {
  const f = await fixture(t, { trigger: true, totals: [53] });
  const evaluate = globalThis.Roll.prototype.evaluate;
  globalThis.Roll.prototype.evaluate = async function () {
    const result = await evaluate.call(this);
    globalThis.game.users.unshift({ id: "a-gm", active: true, isGM: true });
    return result;
  };
  await f.hpUpdate(0);
  assert.deepEqual(f.data().injuries, []);
  assert.deepEqual(f.messages, []);
});

test("a bleed reaching zero HP can prompt without holding the injury mutation queue open", async t => {
  const f = await fixture(t, { trigger: true, hp: 2, totals: [77, 40], rolls: [1, 3] });
  await f.wounds.rollRandom(f.actor);
  await f.recovery.advanceActorRecovery(f.actor, { rounds: 1 });
  await until(() => f.flags.scarPrompt?.state === "rolled");
  assert.equal(f.dialogs.length, 1);
  assert.equal(f.actor.system.attributes.hp.value, 0);
  assert.deepEqual(f.data().injuries, []);
  assert.deepEqual(f.damage, [3]);
  assert.deepEqual(f.errors, []);
});
