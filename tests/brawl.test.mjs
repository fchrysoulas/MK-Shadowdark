import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const hooks = new Map();
globalThis.Hooks = {
  on(name, callback) { hooks.set(name, [...(hooks.get(name) ?? []), callback]); },
  once(name, callback) { this.on(name, callback); },
  call() { return true; }
};
const { actOnBrawl, addBrawlEntry, cardContent, handleBrawlMessage, opposedWinner, renderBrawlCard, startBrawl } = await import("../scripts/brawl/brawl.js");
await import("../scripts/auto-damage/auto-apply-damage.js");

let sequence = 0;
const translations = JSON.parse(await readFile(new URL("../lang/en.json", import.meta.url), "utf8"));

function fixture({ attackerTotal = 16, defenderTotal = 12, npc = false, autoDamage = false, rollMode = "publicroll" } = {}) {
  const gm = { id: "gm", isGM: true, active: true };
  const player = { id: "player", active: true };
  const defenderOwner = { id: "defender-owner", active: true };
  const stranger = { id: "stranger", active: true };
  const users = [gm, player, defenderOwner, stranger];
  const messages = new Map();
  const rolls = [];
  const dialogs = [];
  const warnings = [];
  const totals = { attacker: attackerTotal, defender: defenderTotal };
  const visibility = { mode: rollMode };
  let cancelled = false;
  const actor = (id, owner) => ({
    uuid: `Actor.${id}`, name: id, type: "Player",
    testUserPermission: user => user.id === owner.id,
    getRollData: () => ({}),
    async applyDamage(amount) { this.system.attributes.hp.value -= amount; },
    system: { attributes: { hp: { value: 12, max: 12 } }, rollConfigGenerators: { check(config) {
      config.mainRoll = { formula: "1d20 + 2", dc: 12, advantage: 0, type: "main" };
      config.type = "check";
    } } }
  });
  const attacker = actor("attacker", player);
  const defender = actor("defender", defenderOwner);
  if (npc) { defender.type = "NPC"; defender.testUserPermission = () => false; }
  const scene = { id: "scene" };
  const token = (id, actor) => ({ id, uuid: `Scene.scene.Token.${id}`, name: actor.name, documentName: "Token", parent: scene, actor });
  const attackerToken = token("attacker", attacker);
  const defenderToken = token("defender", defender);
  attacker.getActiveTokens = () => [{ document: attackerToken }];
  const documents = new Map([attacker, defender, attackerToken, defenderToken].map(doc => [doc.uuid, doc]));
  const createMessage = data => {
    const message = {
      id: `brawl-${++sequence}`, author: game.user, flags: data.flags ?? {}, content: data.content ?? "", rolls: data.rolls ?? [],
      whisper: data.whisper ?? [], blind: data.blind ?? false,
      async delete() { messages.delete(this.id); },
      updates: 0,
      getFlag(scope, key) { return this.flags[scope]?.[key]; },
      async setFlag(scope, key, value) { (this.flags[scope] ??= {})[key] = structuredClone(value); },
      async update(changes) {
        this.updates++;
        for (const [key, value] of Object.entries(changes)) {
          if (key.startsWith("flags.")) {
            const [, scope, ...path] = key.split(".");
            (this.flags[scope] ??= {})[path.join(".")] = value;
          } else this[key] = value;
        }
        for (const callback of hooks.get("updateChatMessage") ?? []) callback(this, changes, {}, game.user.id);
        return this;
      }
    };
    messages.set(message.id, message);
    return message;
  };
  globalThis.game = {
    user: player, users, messages: { get: id => messages.get(id), [Symbol.iterator]: () => messages.values() },
    settings: { get: (_scope, key) => key === "autoDamageEnabled" && autoDamage },
    modules: new Map(),
    i18n: {
      localize: key => translations[key] ?? key,
      format: (key, data) => Object.entries(data).reduce((text, [key, value]) => text.replaceAll(`{${key}}`, value), translations[key] ?? key)
    }
  };
  player.targets = new Set([{ document: defenderToken }]);
  globalThis.canvas = { scene, tokens: { controlled: [] } };
  globalThis.fromUuid = async uuid => documents.get(uuid);
  globalThis.ui = { notifications: { warn: text => warnings.push(text) } };
  globalThis.foundry = { utils: { getProperty: (object, path) => path.split(".").reduce((value, key) => value?.[key], object) } };
  globalThis.document = { createElement: () => ({
    innerHTML: "", set textContent(value) { this.innerHTML = String(value); }, querySelector: () => null, appendChild() {}
  }) };
  globalThis.ChatMessage = { create: async data => createMessage(data), getSpeaker: ({ actor }) => ({ actor: actor.uuid }) };
  globalThis.shadowdark = { dice: {
    rollDialog: async config => { dialogs.push(config); config.mainRoll.advantage = 1; config.rollMode = visibility.mode; return !cancelled; },
    roll: async config => {
      rolls.push(structuredClone(config));
      const total = dialogs.at(-1).actorUuid === attacker.uuid ? totals.attacker : totals.defender;
      const roll = {
        total, options: { type: config.type },
        toMessage: async (data, { rollMode }) => {
          const whisper = rollMode === "selfroll" ? [game.user.id] : ["gmroll", "blindroll"].includes(rollMode) ? [gm.id] : [];
          return createMessage({ ...data, rolls: [roll], whisper, blind: rollMode === "blindroll" });
        }
      };
      return roll;
    }
  } };
  const state = message => message.getFlag("mk-shadowdark", "brawl");
  const newest = () => Array.from(messages.values()).at(-1);
  async function start() {
    game.user = player;
    assert.equal(await startBrawl(attacker), true);
    const request = newest();
    game.user = gm;
    await handleBrawlMessage(request);
    return Array.from(messages.values()).findLast(state);
  }
  async function defend(card, ability = "dex", user = defenderOwner) {
    game.user = user;
    assert.equal(await actOnBrawl(card, ability), true);
    const response = newest();
    game.user = gm;
    await handleBrawlMessage(response);
    return Array.from(messages.values()).findLast(state);
  }
  async function reroll(card, user = player) {
    game.user = user;
    assert.equal(await actOnBrawl(card, "reroll"), true);
    const response = newest();
    game.user = gm;
    await handleBrawlMessage(response);
    return response;
  }
  return { gm, player, defenderOwner, stranger, attacker, defender, attackerToken, defenderToken, messages, newest,
    rolls, dialogs, warnings, totals, visibility, createMessage, state, start, defend, reroll, cancel: (value = true) => { cancelled = value; } };
}

test("opposed Brawl compares totals with a neutral tie", () => {
  assert.equal(opposedWinner(15, 10), "attacker");
  assert.equal(opposedWinner(10, 15), "defender");
  assert.equal(opposedWinner(10, 10), "tie");
  assert.equal(opposedWinner(null, 10), null);
});

test("only the defense prompt appears before both rolls, and their result is posted after the defense", async () => {
  const f = fixture();
  const prompt = await f.start();
  assert.match(prompt.content, /defender, roll STR or DEX/);
  assert.doesNotMatch(prompt.content, /mk-brawl-card|mk-brawl-participant|wins the brawl/);
  const result = await f.defend(prompt);
  const log = Array.from(f.messages.values());
  assert.deepEqual(log.map(message => message.rolls[0]?.total), [16, 12, undefined]);
  assert.equal(log.at(-1), result);
  assert.match(result.content, /STR: 16.*DEX: 12.*attacker wins the brawl/s);
});

test("retrying an interrupted prompt removal leaves exactly one result", async () => {
  const f = fixture();
  const prompt = await f.start();
  const remove = prompt.delete.bind(prompt);
  prompt.delete = () => { throw new Error("interrupted"); };
  await assert.rejects(f.defend(prompt), /interrupted/);
  const response = Array.from(f.messages.values()).at(-2);
  const result = f.newest();
  prompt.delete = remove;
  await handleBrawlMessage(response);
  assert.equal(f.messages.has(prompt.id), false);
  assert.equal(f.messages.size, 3);
  assert.equal(f.newest(), result);
});

test("attacker STR and defender DEX name the winner and give open-ended examples without an outcome form", async () => {
  const f = fixture();
  const card = await f.defend(await f.start());
  assert.deepEqual(f.dialogs.map(config => config.check.stat), ["str", "dex"]);
  assert.equal(f.rolls[0].advantage, 1);
  assert.equal(f.rolls[0].dc, undefined);
  assert.equal(f.rolls[0].canCritical, false);
  assert.equal(f.state(card).winner, "attacker");
  assert.equal(f.state(card).status, "resolved");
  assert.match(card.content, /<strong class="mk-brawl-winner">attacker<\/strong>/);
  assert.match(card.content, /<strong>defender<\/strong>/);
  assert.match(card.content, /whatever makes sense in the scene/);
  assert.match(card.content, /grappling, shoving, or inflicting 1d4 damage/);
  assert.doesNotMatch(card.content, /data-mk-brawl-action|<button|<input|<textarea|<select/);
  assert.equal(f.state(card).outcome, undefined);
  for (const action of ["grapple", "shove", "damage"]) assert.equal(await actOnBrawl(card, action), false);
});

test("a winning defender gets the same open-ended result", async () => {
  const f = fixture({ attackerTotal: 8, defenderTotal: 18 });
  const card = await f.defend(await f.start(), "str");
  assert.equal(f.state(card).winner, "defender");
  assert.equal(f.state(card).status, "resolved");
  assert.match(card.content, /<strong class="mk-brawl-winner">defender<\/strong>/);
  assert.match(card.content, /<strong>attacker<\/strong>/);
  assert.match(card.content, /defender wins the brawl/);
  assert.doesNotMatch(card.content, /data-mk-brawl-action/);
});

test("the native visibility selector controls both Brawl rolls and the result card", async () => {
  for (const mode of ["publicroll", "gmroll", "blindroll", "selfroll"]) {
    const f = fixture({ rollMode: mode });
    const card = await f.start();
    const request = Array.from(f.messages.values()).find(message => message.getFlag("mk-shadowdark", "brawlRequest"));
    const expected = mode === "publicroll" ? [] : mode === "selfroll" ? [f.player.id] : [f.gm.id];
    assert.deepEqual(request.whisper, expected, mode);
    assert.deepEqual(card.whisper, expected, mode);
    assert.equal(card.blind, mode === "blindroll", mode);
    const invite = Array.from(f.messages.values()).find(message => message.getFlag("mk-shadowdark", "brawlTurn"));
    if (mode === "publicroll") assert.equal(invite, undefined);
    else {
      assert.deepEqual(invite.whisper, [f.defenderOwner.id]);
      assert.equal(invite.blind, false);
      assert.doesNotMatch(JSON.stringify([invite.flags, invite.content]), /"total"|STR: 16/);
    }
    const result = await f.defend(invite ?? card);
    if (invite) assert.equal(f.messages.has(invite.id), false);
    const response = Array.from(f.messages.values()).at(-2);
    assert.deepEqual(response.whisper, mode === "publicroll" ? [] : mode === "selfroll" ? [f.defenderOwner.id] : [f.gm.id], mode);
    assert.deepEqual(result.whisper, mode === "publicroll" ? [] : [f.gm.id], mode);
    assert.equal(result.blind, mode === "blindroll", mode);
    assert.equal(f.state(result).status, "resolved");
  }
});

test("a blind tie sends the attacker and then the defender a fresh actionable whisper", async () => {
  const f = fixture({ attackerTotal: 12, defenderTotal: 12, rollMode: "blindroll" });
  await f.start();
  const tie = await f.defend(f.newest());
  const reroll = f.newest();
  assert.deepEqual(reroll.whisper, [f.player.id]);
  assert.equal(reroll.getFlag("mk-shadowdark", "brawlTurn").messageId, tie.id);
  f.totals.attacker = 18;
  await f.reroll(reroll);
  assert.equal(f.messages.has(reroll.id), false);
  assert.deepEqual(f.newest().whisper, [f.defenderOwner.id]);
  const result = await f.defend(f.newest());
  assert.equal(f.state(result).winner, "attacker");
  assert.deepEqual(result.whisper, [f.gm.id]);
});

test("a private defense does not expose its total through a previously public result card", async () => {
  const f = fixture();
  const card = await f.start();
  assert.deepEqual(card.whisper, []);
  f.visibility.mode = "blindroll";
  const result = await f.defend(card);
  assert.deepEqual(result.whisper, [f.gm.id]);
  assert.equal(result.blind, true);
});

test("a tied contest requires a new opposed roll before offering outcomes", async () => {
  const f = fixture({ attackerTotal: 14, defenderTotal: 14 });
  const card = await f.defend(await f.start());
  assert.equal(f.state(card).status, "reroll");
  assert.equal(f.state(card).round, 2);
  assert.equal(f.state(card).winner, "tie");
  assert.doesNotMatch(card.content, /mk-brawl-winner|mk-brawl-note/);
  assert.match(card.content, /data-mk-brawl-action="reroll"/);
  for (const action of ["grapple", "shove", "damage"]) assert.ok(!card.content.includes(`data-mk-brawl-action="${action}"`));
  assert.equal(await actOnBrawl(card, "damage"), false);
  assert.equal(f.rolls.length, 2);
});

test("repeated ties reroll both sides through native dialogs until a winner is announced", async () => {
  const f = fixture({ attackerTotal: 14, defenderTotal: 14, autoDamage: true });
  let card = await f.defend(await f.start());
  Object.assign(f.totals, { attacker: 10, defender: 10 });
  await f.reroll(card);
  assert.equal(f.state(card).status, "opposed");
  assert.equal(f.state(card).attacker.total, 10);
  assert.equal(f.state(card).defender.total, null);
  card = await f.defend(card, "str");
  assert.equal(f.state(card).status, "reroll");
  assert.equal(f.state(card).round, 3);
  assert.equal(f.attacker.system.attributes.hp.value, 12);
  assert.equal(f.defender.system.attributes.hp.value, 12);
  Object.assign(f.totals, { attacker: 18, defender: 12 });
  await f.reroll(card);
  card = await f.defend(card);
  assert.equal(f.state(card).status, "resolved");
  assert.equal(f.state(card).winner, "attacker");
  assert.deepEqual(f.dialogs.map(config => config.check.stat), ["str", "dex", "str", "str", "str", "dex"]);
  assert.ok(f.rolls.every(config => config.advantage === 1 && config.canCritical === false));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(f.defender.system.attributes.hp.value, 12);
  assert.equal(f.rolls.filter(config => config.type === "damage").length, 0);
});

test("a defender can win the rerolled contest", async () => {
  const f = fixture({ attackerTotal: 14, defenderTotal: 14 });
  let card = await f.defend(await f.start());
  Object.assign(f.totals, { attacker: 8, defender: 18 });
  await f.reroll(card);
  card = await f.defend(card, "str");
  assert.equal(f.state(card).winner, "defender");
  assert.equal(f.state(card).status, "resolved");
});

test("stale and duplicate rolls cannot be reused for a new opposed round", async () => {
  const f = fixture({ attackerTotal: 14, defenderTotal: 14 });
  let card = await f.start();
  card = await f.defend(card, "str");
  const oldDefense = Array.from(f.messages.values()).at(-2);
  await Promise.all([handleBrawlMessage(oldDefense), handleBrawlMessage(oldDefense)]);
  assert.equal(f.state(card).round, 2);
  Object.assign(f.totals, { attacker: 18, defender: 12 });
  const attackerReroll = await f.reroll(card);
  await Promise.all([handleBrawlMessage(oldDefense), handleBrawlMessage(attackerReroll), handleBrawlMessage(attackerReroll)]);
  assert.equal(f.state(card).status, "opposed");
  assert.equal(f.state(card).defender.total, null);
  card = await f.defend(card);
  const staleChoice = f.createMessage({ flags: { "mk-shadowdark": { brawlResponse: { messageId: card.id, round: 1, outcome: "damage" } } } });
  await handleBrawlMessage(staleChoice);
  assert.equal(f.state(card).status, "resolved");
  assert.equal(f.rolls.filter(config => config.type === "damage").length, 0);
});

test("rerolls require the attacker's owner or GM and cancelling either dialog preserves its pending check", async () => {
  const f = fixture({ attackerTotal: 14, defenderTotal: 14, npc: true });
  const card = await f.defend(await f.start(), "str", f.gm);
  for (const user of [f.defenderOwner, f.stranger]) {
    game.user = user;
    assert.equal(await actOnBrawl(card, "reroll"), false);
  }
  game.user = f.player;
  f.cancel();
  assert.equal(await actOnBrawl(card, "reroll"), false);
  assert.equal(f.state(card).status, "reroll");
  f.cancel(false);
  await f.reroll(card, f.gm);
  f.cancel();
  assert.equal(await actOnBrawl(card, "dex"), false);
  assert.equal(f.state(card).status, "opposed");
  assert.equal(f.state(card).defender.total, null);
  assert.equal(f.rolls.length, 3);
});

test("the chat reroll button is enabled only for the attacker's owner and GMs", async () => {
  const f = fixture({ attackerTotal: 14, defenderTotal: 14 });
  const card = await f.defend(await f.start());
  for (const user of [f.player, f.gm, f.defenderOwner, f.stranger]) {
    game.user = user;
    const button = { dataset: {}, addEventListener() {} };
    renderBrawlCard(card, { querySelectorAll: () => [button] });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(button.disabled, ![f.player, f.gm].includes(user));
  }
});

test("a GM reconnect reopens ties saved under the previous no-effect rule without replaying old defense rolls", async () => {
  const f = fixture({ attackerTotal: 14, defenderTotal: 14 });
  const card = await f.defend(await f.start());
  const legacy = { ...f.state(card), status: "resolved" };
  delete legacy.round;
  await card.setFlag("mk-shadowdark", "brawl", legacy);
  for (const message of f.messages.values()) {
    const response = message.getFlag("mk-shadowdark", "brawlResponse");
    if (response) { delete response.round; delete response.side; }
  }
  for (const callback of hooks.get("userConnected") ?? []) callback();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(f.state(card).status, "reroll");
  assert.equal(f.state(card).round, 2);
  assert.match(card.content, /data-mk-brawl-action="reroll"/);
  for (const callback of hooks.get("userConnected") ?? []) callback();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(f.state(card).round, 2);
});

test("saved outcome prompts become open-ended results when the GM reconnects", async () => {
  const f = fixture();
  const card = await f.defend(await f.start());
  await card.setFlag("mk-shadowdark", "brawl", { ...f.state(card), status: "choice" });
  card.content = '<button data-mk-brawl-action="grapple">Grapple</button>';
  for (const callback of hooks.get("userConnected") ?? []) callback();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(f.state(card).status, "resolved");
  assert.match(card.content, /whatever makes sense in the scene/);
  assert.doesNotMatch(card.content, /data-mk-brawl-action|<button|<input|<textarea/);
});

test("NPC defense is available to the GM and announces its winner", async () => {
  const f = fixture({ npc: true, attackerTotal: 5, defenderTotal: 18 });
  const card = await f.start();
  game.user = f.player;
  assert.equal(await actOnBrawl(card, "dex"), false);
  const result = await f.defend(card, "str", f.gm);
  assert.equal(f.state(result).status, "resolved");
  assert.equal(f.state(result).winner, "defender");
});

test("duplicate requests and defense submissions create one card and accept one defense", async () => {
  const f = fixture();
  game.user = f.player;
  await startBrawl(f.attacker);
  const request = f.newest();
  game.user = f.gm;
  await Promise.all([handleBrawlMessage(request), handleBrawlMessage(request)]);
  assert.equal(f.messages.size, 2);
  const card = f.newest();
  const result = await f.defend(card);
  const response = Array.from(f.messages.values()).at(-2);
  await Promise.all([handleBrawlMessage(response), handleBrawlMessage(response)]);
  assert.deepEqual(Array.from(f.messages.values()), [request, response, result]);
});

test("deleting a Brawl card does not recreate it when its request is replayed", async () => {
  const f = fixture();
  const card = await f.start();
  const request = Array.from(f.messages.values()).find(message => message.getFlag("mk-shadowdark", "brawlRequest"));
  assert.equal(request.getFlag("mk-shadowdark", "brawlCardId"), card.id);
  f.messages.delete(card.id);
  await handleBrawlMessage(request);
  assert.equal(f.messages.size, 1);
});

test("Brawl examples do not roll or apply damage even with Auto Damage enabled", async () => {
  const f = fixture({ autoDamage: true });
  const card = await f.start();
  for (const callback of hooks.get("createChatMessage") ?? []) callback(card, {}, f.gm.id);
  await new Promise(resolve => setImmediate(resolve));
  await f.defend(card);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(card.getFlag("mk-shadowdark", "autoDamageProcessed"), undefined);
  assert.equal(f.rolls.filter(config => config.type === "damage").length, 0);
  assert.deepEqual(card.rolls, []);
  assert.equal(f.attacker.system.attributes.hp.value, 12);
  assert.equal(f.defender.system.attributes.hp.value, 12);
});

test("forged commands and non-GM clients cannot resolve an opponent's Brawl", async () => {
  const f = fixture();
  const card = await f.start();
  game.user = f.stranger;
  const forged = f.createMessage({ rolls: [{ total: 20 }], flags: { "mk-shadowdark": { brawlResponse: { messageId: card.id, ability: "dex" } } } });
  await handleBrawlMessage(forged);
  game.user = f.gm;
  await handleBrawlMessage(forged);
  assert.equal(f.state(card).status, "opposed");
  game.user = f.defenderOwner;
  assert.equal(await actOnBrawl(card, "con"), false);
});

test("cancelled native dialogs produce no request or defense result", async () => {
  let f = fixture();
  f.cancel();
  assert.equal(await startBrawl(f.attacker), false);
  assert.equal(f.messages.size, 0);
  assert.equal(f.rolls.length, 0);
  f = fixture();
  const card = await f.start();
  f.cancel();
  game.user = f.defenderOwner;
  assert.equal(await actOnBrawl(card, "dex"), false);
  assert.equal(f.state(card).defender.total, null);
  assert.equal(f.rolls.length, 1);
});

test("Brawl needs an active GM, a source token and exactly one other valid target", async () => {
  for (const invalid of ["noGM", "noTarget", "multiple", "self", "wrongScene", "noSource", "noOwnership", "boat"]) {
    const f = fixture();
    if (invalid === "noGM") f.gm.active = false;
    if (invalid === "noTarget") f.player.targets.clear();
    if (invalid === "multiple") f.player.targets.add({ document: f.attackerToken });
    if (invalid === "self") f.player.targets = new Set([{ document: f.attackerToken }]);
    if (invalid === "wrongScene") f.defenderToken.parent = { id: "other" };
    if (invalid === "noSource") f.attacker.getActiveTokens = () => [];
    if (invalid === "noOwnership") game.user = f.stranger;
    if (invalid === "boat") f.attacker.type = "boat";
    assert.equal(await startBrawl(f.attacker), false, invalid);
    assert.equal(f.messages.size, 0, invalid);
  }
});

test("card text escapes actor names", async () => {
  const f = fixture();
  const card = await f.start();
  const state = structuredClone(f.state(card));
  state.attacker.name = '<img src=x onerror="alert(1)">';
  assert.doesNotMatch(cardContent(state), /<img/);
  assert.match(cardContent(state), /&lt;img/);
});

test("Brawl appears once as a native weapon row on melee/NPC sheets and the optional Character Dashboard", () => {
  const f = fixture();
  for (const kind of ["melee", "npc", "dashboard"]) {
    const entries = [];
    const content = { append: entry => entries.push(entry) };
    const header = { textContent: kind === "npc" ? "SHADOWDARK.sheet.npc.attacks_label" : "SHADOWDARK.sheet.player.melee_attacks" };
    const box = { querySelector: selector => selector.includes("label") ? header : content };
    const root = {
      querySelector: selector => selector === "[data-mk-brawl-entry]" ? entries[0] : kind === "dashboard" ? content : null,
      querySelectorAll: () => kind === "dashboard" ? [] : [box]
    };
    globalThis.document = { createElement: tag => ({
      tag, dataset: {}, attributes: {}, children: [], addEventListener() {},
      setAttribute(key, value) { this.attributes[key] = value; },
      append(...children) { this.children.push(...children); }
    }) };
    addBrawlEntry({ actor: f.attacker }, root);
    addBrawlEntry({ actor: f.attacker }, root);
    assert.equal(entries.length, 1, kind);
    assert.equal(entries[0].tag, "div");
    assert.equal(entries[0].className, "attack item mk-brawl-entry");
    const [attack, subtext] = entries[0].children;
    assert.equal(attack.tag, "a");
    assert.equal(attack.className, "rollable");
    assert.equal(attack.attributes["aria-disabled"], "false");
    assert.match(attack.innerHTML, /fa-dice-d20.*class="item-name">Brawl/);
    assert.equal(subtext.className, "item-subtext");
    assert.equal(subtext.textContent, "Melee • Close • STR vs STR / DEX");
  }
});
