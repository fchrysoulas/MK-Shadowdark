import { WOUND_MIGRATION_VERSION } from "../../scripts/detailed-wounds/detailed-wounds-migration.js";
import { normalizeInjuryListData } from "../../scripts/detailed-wounds/injury-list-core.js";

let fixtureId = 0;
export async function woundFixture(t, { data = { version: 4, injuries: [] }, locations, totals = [77], rolls = [2, 3, 1, 4], hp = 10, effects = [], enabled = true, migrationVersion = WOUND_MIGRATION_VERSION, trigger = false, confirmations = [true] } = {}) {
  const names = ["Hooks", "game", "foundry", "Roll", "ChatMessage", "CONFIG", "CONST", "ui"];
  const previous = new Map(names.map(name => [name, globalThis[name]]));
  t.after(() => { for (const [name, value] of previous) { if (value === undefined) delete globalThis[name]; else globalThis[name] = value; } });
  const once = new Map();
  const hooks = new Map();
  const formulas = [], messages = [], writes = [], damage = [], contexts = [], dialogs = [], errors = [], statuses = [], settingWrites = [];
  const flags = { detailedWounds: structuredClone(locations ? { version: 3, locations } : data) };
  const actor = {
    documentName: "Actor", type: "Player", name: "Hero", id: "hero", uuid: "Actor.hero", isOwner: true,
    system: { attributes: { hp: { value: hp, max: 10 } } }, effects,
    getFlag: (_scope, key) => flags[key],
    async setFlag(_scope, key, value) {
      flags[key] = value && typeof value === "object" && !Array.isArray(value) ? { ...flags[key], ...structuredClone(value) } : structuredClone(value);
      for (const deletion of Object.keys(flags[key] ?? {}).filter(name => name.startsWith("-="))) {
        delete flags[key][deletion.slice(2)]; delete flags[key][deletion];
      }
      writes.push({ key, value: structuredClone(flags[key]) });
    },
    async applyDamage(amount) {
      damage.push(amount);
      const update = hpUpdate(Math.max(0, Math.min(10, this.system.attributes.hp.value - amount)));
      // Foundry broadcasts update hooks without awaiting their async listeners.
      if (!trigger) await update;
    },
    async toggleStatusEffect(status) { statuses.push(status); },
    async createEmbeddedDocuments(_type, entries) {
      for (const entry of entries) actor.effects.push({ ...entry,
        async update(changes) { Object.assign(this, changes); },
        async delete() { actor.effects.splice(actor.effects.indexOf(this), 1); }
      });
    },
    sheet: { render() {} }
  };
  const mod = { version: "test", api: { deathTimer: { async withDamageContext(_actor, context, apply) { contexts.push(context); return apply(); } } } };
  const combat = { id: "battle", round: 1, combatants: [{ actor }, { actor }] };
  globalThis.Hooks = {
    on(name, callback) { if (!hooks.has(name)) hooks.set(name, []); hooks.get(name).push(callback); },
    once(name, callback) { if (!once.has(name)) once.set(name, []); once.get(name).push(callback); }
  };
  globalThis.game = {
    system: { id: "shadowdark" }, user: { id: "gm", isGM: true }, users: [{ id: "gm", isGM: true, active: true }],
    actors: [actor], combats: [combat], combat, scenes: [], modules: new Map([["mk-shadowdark", mod]]), dice3d: {},
    settings: { get: (_scope, key) => key === "detailedWoundsMigrationVersion" ? migrationVersion : enabled,
      async set(_scope, key, value) { settingWrites.push({ key, value }); migrationVersion = value; } }
  };
  globalThis.foundry = { applications: { api: { DialogV2: { async confirm(config) { dialogs.push(config); const result = confirmations.shift(); return typeof result === "function" ? result() : result; } } } } };
  globalThis.CONFIG = { specialStatusEffects: { BLIND: "blind" }, statusEffects: [{ id: "blind" }] };
  globalThis.CONST = { ACTIVE_EFFECT_MODES: { ADD: 2 }, DICE_ROLL_MODES: { PUBLIC: "publicroll" } };
  globalThis.ui = { notifications: { error: message => errors.push(message) } };
  let total = totals[0] ?? 77;
  globalThis.Roll = class {
    static create(formula) { return new this(formula); }
    constructor(formula) { this.formula = formula; this.terms = [{ faces: Number(formula.match(/^1d(\d+)$/)?.[1]) || 0 }]; formulas.push(formula); }
    async evaluate() { this.total = this.formula === "1d100" ? (total = totals.shift() ?? total) : (rolls.shift() ?? 1); return this; }
    async render() { return `<div class="dice-roll"><div class="dice-result"><h4 class="dice-total">${this.total}</h4><div class="dice-text"><div class="dice-formula">${this.formula}</div></div></div></div>`; }
    async toMessage(message, options) { messages.push({ ...message, ...options, rolls: [this] }); }
  };
  globalThis.ChatMessage = { getSpeaker: () => ({ actor: actor.id }) };
  const id = ++fixtureId;
  await import(`../../scripts/detailed-wounds/detailed-wounds.js?fixture=${id}`);
  const recovery = await import(`../../scripts/detailed-wounds/recovery-runtime.js?fixture=${id}`);
  const scarTrigger = trigger ? await import(`../../scripts/detailed-wounds/zero-hp-trigger.js?fixture=${id}`) : null;
  for (const callback of once.get("init") ?? []) await callback();
  for (const callback of once.get("ready") ?? []) await callback();
  async function emit(name, ...args) { for (const callback of hooks.get(name) ?? []) await callback(...args); }
  async function hpUpdate(value, nested = false) {
    const change = nested ? { system: { attributes: { hp: { value } } } } : { "system.attributes.hp.value": value };
    const options = {};
    await emit("preUpdateActor", actor, change, options);
    actor.system.attributes.hp.value = value;
    await emit("updateActor", actor, change, options);
  }
  return { actor, flags, combat, recovery, trigger: scarTrigger, wounds: mod.api.wounds, formulas, messages, writes, damage, contexts, dialogs, errors, statuses, settingWrites,
    data: () => normalizeInjuryListData(flags.detailedWounds), emit, hpUpdate,
    injury: location => normalizeInjuryListData(flags.detailedWounds).injuries.find(injury => injury.location === location) };
}
