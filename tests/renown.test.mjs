import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  RENOWN_EVENTS, getRenown, getRenownBonus, getRenownTier, getStartingRenown, hasDoubleOnes, levelRenownUpdate
} from "../scripts/libs/renown-rules.js";

const english = JSON.parse(readFileSync(new URL("../lang/en.json", import.meta.url), "utf8"));
let sequence = 0;
async function fixture(t, { enabled = true, gm = true, renown = 5, cha = -2 } = {}) {
  const globals = ["Hooks", "game", "foundry", "ui"];
  const previous = new Map(globals.map(key => [key, globalThis[key]]));
  t.after(() => { for (const [key, value] of previous) { if (value === undefined) delete globalThis[key]; else globalThis[key] = value; } });
  const hooks = new Map(), once = new Map(), dialogs = [], writes = [];
  const module = { api: {} };
  let active = enabled;
  globalThis.Hooks = { on: (key, callback) => hooks.set(key, callback), once: (key, callback) => once.set(key, callback) };
  globalThis.game = {
    system: { id: "shadowdark" }, user: { id: "user", isGM: gm }, actors: [], modules: new Map([["mk-shadowdark", module]]),
    settings: { get: (_scope, key) => key === "renownRulesEnabled" ? active : undefined },
    i18n: { format: (key, data) => (english[key] ?? key).replace(/\{(\w+)\}/g, (_match, name) => data[name]) }
  };
  globalThis.foundry = { applications: { api: { DialogV2: class {
    static async wait(options) { dialogs.push(options); return null; }
    static async confirm() { return false; }
  } } } };
  globalThis.ui = { windows: {}, notifications: { error() {} } };
  const apply = change => {
    for (const [path, value] of Object.entries(change)) {
      const parts = path.split("."); let target = actor;
      for (const part of parts.slice(0, -1)) target = target[part] ??= {};
      target[parts.at(-1)] = value;
    }
  };
  const actor = {
    documentName: "Actor", type: "Player", uuid: "Actor.hero", name: "Hero", isOwner: true,
    system: { renown, abilities: { cha: { mod: cha } }, level: { value: 2 } }, flags: {},
    getFlag(scope, key) { return this.flags[scope]?.[key]; },
    updateSource: apply,
    async update(change) { writes.push(change); apply(change); return actor; }
  };
  game.actors.push(actor);
  const runtime = await import(`../scripts/renown/renown.js?test=${++sequence}`);
  once.get("ready")();
  return { actor, runtime, hooks, module, dialogs, writes, enable: value => { active = value; } };
}

test("Renown tier boundaries are uncapped and do not penalize negative starting scores", () => {
  for (const [score, bonus] of [[-50, 0], [-1, 0], [0, 0], [3, 0], [4, 1], [7, 1], [8, 2], [11, 2], [12, 3], [27, 3], [1000, 3]]) {
    assert.equal(getRenownTier(score).bonus, bonus);
    assert.equal(getRenown({ system: { renown: score } }), score);
  }
  assert.equal(getStartingRenown({ system: { abilities: { cha: { mod: -3 } } } }), -3);
  assert.equal(getStartingRenown({ system: { abilities: { cha: { value: 17 } } } }), 3);
});

test("new PCs start at CHA once, while existing actors, duplicates, NPCs and Group actors are preserved", async t => {
  const f = await fixture(t);
  assert.equal(f.actor.system.renown, 5, "ready never migrates or resets existing scores");
  f.hooks.get("preCreateActor")(f.actor);
  assert.equal(f.actor.system.renown, -2);
  assert.equal(f.actor.getFlag("mk-shadowdark", "renownInitialized"), true);
  f.actor.system.renown = 27;
  f.hooks.get("preCreateActor")(f.actor);
  assert.equal(f.actor.system.renown, 27);
  for (const actor of [
    { type: "NPC" }, { type: "Player", flags: { "mk-shadowdark": { isGroup: true } } },
    { type: "Player", _stats: { duplicateSource: "Actor.original" } }
  ]) f.runtime.prepareStartingRenown({ ...actor, system: { renown: 17 }, updateSource() { assert.fail("must preserve actor"); } });
});

test("level gains add their delta to the same update without retroactive awards, CHA resets or secondary hooks", async t => {
  const f = await fixture(t, { gm: false, renown: -2 });
  const nested = { system: { level: { value: 4 } } };
  f.hooks.get("preUpdateActor")(f.actor, nested);
  assert.equal(nested.system.renown, 0);
  assert.equal(f.actor.system.renown, -2, "preUpdate only enriches the pending document update");
  assert.equal(f.writes.length, 0);
  assert.equal(f.hooks.has("updateActor"), false, "no second active-GM award can replay the level gain");
  const explicit = { "system.level.value": 3, "system.renown": 20 };
  f.runtime.prepareLevelRenown(f.actor, explicit);
  assert.equal(explicit["system.renown"], 21);
  for (const change of [{ "system.level.value": 2 }, { "system.level.value": 1 }, { "system.abilities.cha.value": 18 }]) {
    f.runtime.prepareLevelRenown(f.actor, change);
    assert.equal(Object.hasOwn(change, "system.renown"), false);
  }
  assert.equal(levelRenownUpdate(f.actor, { "system.level.value": "invalid" }), null);
  f.enable(false);
  const disabled = { "system.level.value": 3 };
  f.runtime.prepareLevelRenown(f.actor, disabled);
  assert.deepEqual(disabled, { "system.level.value": 3 });
});

test("GM event controls serialize additive gains and losses and initialize from CHA only explicitly", async t => {
  const f = await fixture(t, { renown: 0 });
  assert.ok((await Promise.all(RENOWN_EVENTS.map(event => f.runtime.adjustRenown(f.actor, event.id)))).every(Boolean));
  assert.equal(f.actor.system.renown, -2);
  assert.equal(await f.runtime.adjustRenown(f.actor, "unlisted"), false);
  assert.equal(await f.runtime.initializeRenown(f.actor), true);
  assert.equal(f.actor.system.renown, -2);
  await f.runtime.openRenown(f.actor);
  assert.ok(f.dialogs.at(-1).buttons.some(button => button.action === "carousing"));
  game.user.isGM = false;
  await f.runtime.openRenown(f.actor);
  assert.equal(f.dialogs.at(-1).buttons.some(button => ["carousing", "event", "initialize"].includes(button.action)), false);
  assert.equal(await f.runtime.adjustRenown(f.actor, "honored"), false);
  assert.equal(await f.runtime.initializeRenown(f.actor), false);
  assert.doesNotMatch(f.runtime.rulesContent(f.actor), /name="renownEvent"/);
  game.user.isGM = true;
  f.enable(false);
  assert.equal(await f.runtime.adjustRenown(f.actor, "honored"), false);
  assert.equal(getRenownBonus(f.actor), 0);
});

function headerFixture(dashboard = false) {
  const children = [];
  const header = {
    ownerDocument: { createElement: () => ({ setAttribute() {}, addEventListener() {}, remove() { children.splice(children.indexOf(this), 1); } }) },
    append: child => children.push(child)
  };
  const input = { closest: () => ({ querySelector: () => header }) };
  const root = {
    querySelectorAll: selector => selector === ".mk-renown-bonus" ? [...children] : dashboard ? [] : [input],
    querySelector: () => dashboard ? header : null
  };
  return { root, children };
}

test("native and observer dashboard headers show the current bonus once and remove it when disabled", async t => {
  const f = await fixture(t, { renown: 12, gm: false });
  f.actor.isOwner = false;
  for (const dashboard of [false, true]) {
    const dom = headerFixture(dashboard);
    f.runtime.renderRenown({ actor: f.actor }, dom.root);
    f.runtime.renderRenown({ actor: f.actor }, [dom.root]);
    assert.equal(dom.children.length, 1);
    assert.equal(dom.children[0].textContent, "+3");
    f.actor.system.renown = 7;
    f.runtime.renderRenown({ actor: f.actor }, dom.root);
    assert.equal(dom.children[0].textContent, "+1");
    f.enable(false);
    f.runtime.renderRenown({ actor: f.actor }, dom.root);
    assert.equal(dom.children.length, 0);
    f.enable(true); f.actor.system.renown = 12;
  }
});

test("double ones reads active raw d6s, never the modified total or discarded dice", () => {
  assert.equal(hasDoubleOnes({ total: 99, dice: [{ faces: 6, results: [{ result: 1 }, { result: 1 }] }] }), true);
  assert.equal(hasDoubleOnes({ total: 2, dice: [{ faces: 6, results: [{ result: 1 }, { result: 2 }] }] }), false);
  assert.equal(hasDoubleOnes({ dice: [{ faces: 6, results: [{ result: 1, discarded: true }, { result: 1 }, { result: 3 }] }] }), false);
  assert.equal(hasDoubleOnes({ dice: [{ faces: 20, results: [{ result: 1 }, { result: 1 }] }] }), false);
});
