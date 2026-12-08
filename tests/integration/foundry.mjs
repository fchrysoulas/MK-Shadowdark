import assert from "node:assert/strict";

export const core = "mk-shadowdark";
export const sheet = "mk-sd-character-sheet";
export const tools = "mk-sd-gm-tools";
const entries = {
  [core]: ["../../scripts/mk-shadowdark.js", "../../scripts/group-sheet/group-sheet.js"],
  [sheet]: ["../../../MK-SD-Character-Sheet/scripts/mk-sd-character-sheet.js",
    "../../../MK-SD-Character-Sheet/scripts/character-dashboard/character-dashboard.js"],
  [tools]: ["../../../MK-SD-GM-Tools/scripts/mk-sd-gm-tools.js",
    "../../../MK-SD-GM-Tools/scripts/gm-screen/gm-screen.js"],
};
let sessionId = 0;

export function documentWithFlags(flags = {}) {
  return {
    flags: structuredClone(flags), writes: [],
    getFlag(scope, key) {
      if (scope !== "core" && !game.modules.get(scope)?.active) throw Error("Inactive flag scope: " + scope);
      return this.flags[scope]?.[key];
    },
    async setFlag(scope, key, value) {
      this.getFlag(scope, key);
      return this.update({ [`flags.${scope}.${key}`]: value });
    },
    async update(changes) {
      this.writes.push(structuredClone(changes));
      for (const [path, value] of Object.entries(changes)) {
        const [prefix, scope, key] = path.split(".");
        assert.equal(prefix, "flags");
        const values = this.flags[scope] ??= {};
        if (key.startsWith("-=")) delete values[key.slice(2)];
        else values[key] = structuredClone(value);
      }
      return this;
    },
  };
}

export async function world(order, { disabled = [] } = {}) {
  const session = ++sessionId;
  const stored = new Map();
  const callbacks = new Map();
  const notifications = [];
  let Dashboard;
  function on(name, fn, once = false) {
    if (!callbacks.has(name)) callbacks.set(name, []);
    callbacks.get(name).push({ fn, once });
  }
  async function fire(name, ...args) {
    const listeners = callbacks.get(name) ?? [];
    callbacks.set(name, listeners.filter(listener => !listener.once));
    await Promise.all(listeners.map(listener => listener.fn(...args)));
  }
  globalThis.Hooks = { on, once: (name, fn) => on(name, fn, true), callAll: fire };
  class PlayerSheet {
    constructor(actor) { this.actor = actor; }
    render() {}
    _onDrop() { assert.fail("Storage drops must never fall through to native item copying"); }
  }
  const gm = { ...documentWithFlags(), id: "gm", isGM: true, active: true };
  const otherGm = { ...documentWithFlags(), id: "backup", isGM: true, active: true };
  const player = { ...documentWithFlags(), id: "player", isGM: false, active: true };
  const users = [gm, otherGm, player];
  users.activeGM = gm;
  users.get = id => users.find(user => user.id === id);
  const modules = new Map([...order, ...disabled].map(id => [id, { id, version: "test", active: order.includes(id) }]));
  globalThis.game = {
    modules, user: gm, users, actors: [], items: [], scenes: [], tables: [], journal: [],
    system: { id: "shadowdark", sheets: { PlayerSheetSD: PlayerSheet } },
    i18n: { localize: key => key },
    settings: {
      storage: new Map([["world", { getItem: key => stored.has(key) ? JSON.stringify(stored.get(key)) : null }]]),
      get: (scope, key) => stored.get(scope + "." + key),
      set: async (scope, key, value) => stored.set(scope + "." + key, structuredClone(value)),
    },
  };
  globalThis.foundry = { documents: { collections: { Actors: { registerSheet: (_id, cls) => { Dashboard = cls; } } } } };
  globalThis.ui = { notifications: { error: msg => notifications.push(msg), warn: msg => notifications.push(msg) } };
  for (const id of order) {
    for (const file of entries[id]) await import(new URL(file + "?world=" + session, import.meta.url));
  }
  return { modules, stored, gm, otherGm, player, notifications, fire, dashboard: actor => new Dashboard(actor),
    async start() { await fire("init"); await fire("ready"); game.ready = true; },
  };
}
