import test from "node:test";
import assert from "node:assert/strict";

import { WOUND_MIGRATION_VERSION, normalizeCurrentWoundData } from "../scripts/detailed-wounds/detailed-wounds-migration.js";

let fixtureId = 0;

async function fixture(t, total, locations = {}, migrationVersion = WOUND_MIGRATION_VERSION, effects = []) {
  const names = ["Hooks", "game", "foundry", "Roll", "ChatMessage", "document"];
  const previous = new Map(names.map(name => [name, globalThis[name]]));
  t.after(() => {
    for (const [name, value] of previous) {
      if (value === undefined) delete globalThis[name];
      else globalThis[name] = value;
    }
  });

  const ready = [];
  const formulas = [];
  const messages = [];
  const statuses = [];
  const writes = [];
  const settingWrites = [];
  let data = normalizeCurrentWoundData({ version: 3, locations: {} });
  Object.assign(data.locations, structuredClone(locations));
  const actor = {
    documentName: "Actor", type: "Player", name: "Hero", uuid: "Actor.hero", isOwner: true,
    system: { abilities: { con: { mod: 0 } } }, effects,
    getFlag: () => data,
    async setFlag(_scope, _key, value) {
      data = structuredClone(value);
      writes.push(data);
    },
    async toggleStatusEffect(id) { statuses.push(id); },
    async createEmbeddedDocuments(_type, entries) {
      for (const entry of entries) {
        const effect = {
          ...entry,
          async update(changes) { Object.assign(this, changes); },
          async delete() { actor.effects.splice(actor.effects.indexOf(this), 1); }
        };
        actor.effects.push(effect);
      }
    }
  };
  const mod = { api: {} };
  globalThis.Hooks = {
    on() {},
    once(name, callback) { if (name === "ready") ready.push(callback); }
  };
  globalThis.game = {
    system: { id: "shadowdark" },
    user: { id: "gm", isGM: true },
    users: [{ id: "gm", active: true, isGM: true }],
    actors: [actor],
    settings: {
      get: () => migrationVersion,
      async set(_scope, key, value) { settingWrites.push({ key, value }); }
    },
    modules: new Map([["mk-shadowdark", mod]]),
    dice3d: {}
  };
  globalThis.foundry = undefined;
  globalThis.Roll = class {
    constructor(formula) {
      this.formula = formula;
      this.terms = [{ faces: Number(formula.match(/^1d(\d+)$/)?.[1]) || 0 }];
      formulas.push(formula);
    }
    async evaluate() {
      this.total = this.formula === "1d100" ? total : this.formula === "1d4" ? 2 : 15;
      return this;
    }
    async toMessage(message, options) { messages.push({ ...message, ...options }); }
  };
  globalThis.ChatMessage = { getSpeaker: ({ actor }) => ({ actor: actor.uuid }) };
  globalThis.document = { createElement: () => ({
    innerHTML: "",
    set textContent(value) { this.innerHTML = String(value); }
  }) };

  await import(`../scripts/detailed-wounds/detailed-wounds.js?roll-test=${++fixtureId}`);
  await Promise.all(ready.map(callback => callback()));
  return { actor, api: mod.api.wounds, formulas, messages, statuses, writes, settingWrites, data: () => data };
}

test("a d100 scar creates no injury and leaves existing wounds and timers intact", async t => {
  const f = await fixture(t, 40, {
    head: { status: "wounded", hits: 1, severityRoll: 3, resultKey: "concussion", durationValue: 2 },
    rightArm: { status: "critical", hits: 2, severityRoll: 9, resultKey: "lostHand" }
  });
  const before = structuredClone(f.data());
  const result = await f.api.rollRandom(f.actor);

  assert.deepEqual(f.formulas, ["1d100"]);
  assert.equal(result.location, null);
  assert.equal(result.result.outcome.key, "scar");
  assert.deepEqual(f.data(), before);
  assert.equal(f.writes.length, 0);
  assert.equal(f.actor.effects.length, 0);
  assert.deepEqual(f.statuses, []);
  assert.match(f.messages[0].flavor, /40: Just a Scar/);
  assert.equal(f.messages[0].rollMode, "publicroll");
  assert.equal(result.roll.terms[0].options.appearance.background, "#b71c1c");
});

test("a single d100 result selects a concussion and rolls only its recovery duration", async t => {
  const f = await fixture(t, 41);
  const result = await f.api.rollRandom(f.actor);

  assert.deepEqual(f.formulas, ["1d100", "1d4"]);
  assert.equal(result.location.key, "head");
  assert.equal(f.data().locations.head.resultKey, "concussion");
  assert.equal(f.data().locations.head.durationValue, 2);
  assert.match(f.messages[0].flavor, /41: Head \/ Concussion/);
});

test("99 selects a lost left leg and applies the existing consolidated score penalties", async t => {
  const f = await fixture(t, 99);
  await f.api.rollRandom(f.actor);

  assert.deepEqual(f.formulas, ["1d100"]);
  assert.equal(f.data().locations.leftLeg.resultKey, "lostLeg");
  assert.equal(f.data().locations.leftLeg.severityRoll, 10);
  assert.deepEqual(f.actor.effects[0].changes.map(({ key, value }) => [key, value]), [
    ["system.abilities.dex.value", "-2"],
    ["system.abilities.str.value", "-2"]
  ]);
  assert.match(f.messages[0].flavor, /99: Left Leg \/ Lost Leg/);
});

test("100 selects the fatal head result and applies Dead", async t => {
  const f = await fixture(t, 100);
  await f.api.rollRandom(f.actor);

  assert.equal(f.data().locations.head.resultKey, "instantDeath");
  assert.deepEqual(f.statuses, ["dead"]);
  assert.deepEqual(f.formulas, ["1d100"]);
  assert.match(f.messages[0].flavor, /100: Head \/ Instant Death/);
});

test("a new wound on an injured location retains severity escalation", async t => {
  const f = await fixture(t, 47, {
    rightArm: { status: "critical", hits: 2, severityRoll: 9, resultKey: "lostHand" }
  });
  await f.api.rollRandom(f.actor);

  assert.equal(f.data().locations.rightArm.resultKey, "lostArm");
  assert.equal(f.data().locations.rightArm.hits, 3);
  assert.equal(f.data().locations.head.status, "ok");
  assert.match(f.messages[0].flavor, /47: Right Arm \/ Lost Arm/);
});

test("a lower random roll cannot escalate a severe head injury into instant death", async t => {
  const f = await fixture(t, 41, {
    head: { status: "critical", hits: 2, severityRoll: 9, resultKey: "lostEye" }
  });
  await f.api.rollRandom(f.actor);

  assert.equal(f.data().locations.head.resultKey, "lostEye");
  assert.equal(f.data().locations.head.hits, 3);
  assert.deepEqual(f.statuses, []);
  assert.deepEqual(f.formulas, ["1d100"]);
  assert.match(f.messages[0].flavor, /41: Head \/ Lost Eye/);
});

test("internal bleeding and worsening body wounds never trigger a death save", async t => {
  const f = await fixture(t, 84);
  await f.api.rollRandom(f.actor);
  assert.equal(f.data().locations.body.resultKey, "internalOrganBleeding");
  assert.equal(f.data().locations.body.status, "critical");
  assert.deepEqual(f.actor.effects[0].changes.map(({ key, value }) => [key, value]), [
    ["system.abilities.con.value", "-1"]
  ]);
  assert.match(f.messages[0].flavor, /Bleeding; -1 CON\./);

  await f.api.worsen(f.actor, "body");
  assert.equal(f.data().locations.body.severityRoll, 10);
  assert.equal(f.data().locations.body.resultKey, "internalOrganBleeding");
  assert.deepEqual(f.formulas, ["1d100"]);
  assert.deepEqual(f.statuses, []);
  assert.equal(f.messages.length, 1);
});

test("lost fingers apply permanent DEX loss and worsen to a lost hand", async t => {
  const f = await fixture(t, 85);
  await f.api.rollRandom(f.actor);
  assert.equal(f.data().locations.rightArm.resultKey, "lostFingers");
  assert.equal(f.data().locations.rightArm.severityRoll, 11);
  assert.deepEqual(f.actor.effects[0].changes.map(({ key, value }) => [key, value]), [
    ["system.abilities.dex.value", "-1"]
  ]);
  assert.deepEqual(f.formulas, ["1d100"]);
  await f.api.rollRandom(f.actor);
  assert.equal(f.data().locations.rightArm.resultKey, "lostHand");
});

test("ear damage improves to a broken jaw and worsens to lost teeth without death", async t => {
  const f = await fixture(t, 89);
  await f.api.rollRandom(f.actor);
  assert.equal(f.data().locations.head.resultKey, "earDamage");
  assert.match(f.messages[0].flavor, /hearing-based WIS/);
  await f.api.worsen(f.actor, "head");
  assert.equal(f.data().locations.head.resultKey, "lostTeeth");
  await f.api.improve(f.actor, "head");
  assert.equal(f.data().locations.head.resultKey, "earDamage");
  await f.api.improve(f.actor, "head");
  assert.equal(f.data().locations.head.resultKey, "brokenJaw");
  assert.deepEqual(f.statuses, []);
});

test("the active GM migrates an existing heart wound without rolling a save or applying Dead", async t => {
  const f = await fixture(t, 41, {
    body: {
      status: "destroyed", hits: 1, severityRoll: 10, resultKey: "heart",
      saveTotal: 5, saveSuccess: false, history: [{ id: "old-heart", note: "Ogre strike" }]
    }
  }, 2);

  assert.equal(f.data().locations.body.resultKey, "internalOrganBleeding");
  assert.equal(f.data().locations.body.status, "critical");
  assert.equal(f.data().locations.body.history[0].note, "Ogre strike");
  assert.deepEqual(f.formulas, []);
  assert.deepEqual(f.statuses, []);
  assert.equal(f.writes.length, 1);
  assert.deepEqual(f.settingWrites, [{ key: "detailedWoundsMigrationVersion", value: WOUND_MIGRATION_VERSION }]);
  assert.deepEqual(f.actor.effects[0].changes.map(({ key, value }) => [key, value]), [
    ["system.abilities.con.value", "-1"]
  ]);
});

test("the active GM refreshes the saved internal bleeding penalty without rewriting wound history", async t => {
  const existingEffect = {
    flags: { "mk-shadowdark": { woundPenalties: true } },
    changes: [{ key: "system.abilities.con.value", value: "-2", mode: 2 }],
    async update(changes) { Object.assign(this, changes); }
  };
  const f = await fixture(t, 41, {
    body: {
      status: "critical", hits: 1, severityRoll: 9, resultKey: "internalOrganBleeding",
      history: [{ id: "old-bleeding", note: "Ogre strike" }]
    }
  }, 3, [existingEffect]);

  assert.equal(f.actor.effects.length, 1);
  assert.equal(f.actor.effects[0], existingEffect);
  assert.deepEqual(existingEffect.changes.map(({ key, value }) => [key, value]), [
    ["system.abilities.con.value", "-1"]
  ]);
  assert.equal(f.data().locations.body.history[0].note, "Ogre strike");
  assert.equal(f.writes.length, 0);
  assert.deepEqual(f.settingWrites, [{ key: "detailedWoundsMigrationVersion", value: WOUND_MIGRATION_VERSION }]);
  assert.deepEqual(f.formulas, []);
  assert.deepEqual(f.statuses, []);
});
