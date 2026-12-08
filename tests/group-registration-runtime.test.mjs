import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { TravelMessageCache, queueTravelMutation, travelPromptChatMessagesSeen } from "../scripts/group-sheet/state.js";
import { ensureGroupAssignments, registerGroupAssignmentsService, setMarchingOrder } from "../scripts/group-sheet/assignments.js";
import { ensureGroupProcedureState, registerGroupProcedureService, setGroupProcedureState } from "../scripts/group-sheet/procedure.js";

// Import the public entry before Foundry supplies application or document classes.
const groupEntry = await import("../scripts/group-sheet/group-sheet.js");
const { handleTravelAssignmentSocketRequest, handleTravelPromptChatMessage } = await import("../scripts/group-sheet/transport.js");
const { registerGroupSheet } = await import("../scripts/group-sheet/registration.js");
const { buildActorCreateDialogContent, getDefaultActorName } = await import("../scripts/group-sheet/actor-create-dialog.js");

function fixture(t) {
  const previous = Object.fromEntries(["game", "ui", "Hooks", "CONFIG", "Actor", "Dialog", "foundry", "fromUuid"]
    .map(key => [key, globalThis[key]]));
  t.after(() => Object.assign(globalThis, previous));
  const gm = { id: "a", isGM: true, active: true };
  const player = { id: "p", isGM: false, active: true };
  const users = new Map([gm, player].map(user => [user.id, user]));
  users[Symbol.iterator] = function* () { yield* this.values(); };
  globalThis.game = { user: gm, users, settings: { settings: new Map() }, actors: [], socket: { on() {} } };
  globalThis.ui = { notifications: { warn() {} } };
  globalThis.foundry = { utils: { deepClone: structuredClone } };
  globalThis.Hooks = { callAll() {} };
  let state = { members: ["Actor.member"], activeMembers: ["Actor.member"] };
  const writes = [];
  const group = { uuid: "Actor.group", documentName: "Actor",
    getFlag: (_scope, key) => key === "isGroup" ? true : state,
    async setFlag(_scope, _key, value) { writes.push(value); state = structuredClone(value); },
    async update(changes) {
      writes.push(changes);
      for (const [path, value] of Object.entries(changes)) state[path.split(".").at(-1)] = structuredClone(value);
    } };
  let control = true;
  const member = { uuid: "Actor.member", documentName: "Actor", testUserPermission: () => control };
  globalThis.fromUuid = async uuid => uuid === group.uuid ? group : uuid === member.uuid ? member : null;
  const request = { activityKind: "travel", activityKey: "lookout", actorUuid: member.uuid,
    groupActorUuid: group.uuid, userId: player.id, assigned: true };
  return { gm, player, group, request, writes, state: () => state,
    revoke: () => { control = false; } };
}

test("malformed travel assignment kinds and values never write flags", async t => {
  const f = fixture(t);
  for (const activityKind of [undefined, null, "", "unknown", {}, "Travel"]) {
    await handleTravelAssignmentSocketRequest({ ...f.request, activityKind });
  }
  await handleTravelAssignmentSocketRequest({ ...f.request, assigned: "false" });
  assert.equal(f.writes.length, 0);
  await handleTravelAssignmentSocketRequest(f.request);
  assert.equal(f.writes.length, 1);
  assert.deepEqual(f.state().travel.activities.lookout.actorUuids, ["Actor.member"]);
});

test("queued assignment revalidates ownership, user removal, membership and GM authority", async t => {
  for (const change of [f => f.revoke(), f => game.users.delete(f.player.id),
    f => { f.state().activeMembers = []; }, f => { f.gm.active = false; }]) {
    const f = fixture(t);
    let release;
    const blocker = queueTravelMutation(f.group.uuid, () => new Promise(resolve => { release = resolve; }));
    await Promise.resolve();
    const request = handleTravelAssignmentSocketRequest(f.request);
    await new Promise(resolve => setImmediate(resolve));
    change(f);
    release();
    await Promise.all([blocker, request]);
    assert.equal(f.writes.length, 0);
  }
});

test("the active GM initializes the Group once and can edit its procedure and marching order", async t => {
  const f = fixture(t);
  f.state().members.push("Actor.second");
  f.state().activeMembers.push("Actor.second");
  for (const ensure of [ensureGroupAssignments, ensureGroupProcedureState]) {
    assert.equal(await ensure(f.group, { user: f.player }), false);
    f.gm.active = false;
    assert.equal(await ensure(f.group), false);
    f.gm.active = true;
    assert.equal(await ensure(f.group), true);
    assert.equal(await ensure(f.group), false);
  }
  const count = f.writes.length;
  await setGroupProcedureState(f.group, "exploration");
  await setMarchingOrder(f.group, ["Actor.second", "Actor.member"]);
  assert.equal(f.writes.length, count + 2);
  assert.equal(f.state().procedure.state, "exploration");
  assert.deepEqual(f.state().assignments.exploration.order, ["Actor.second", "Actor.member"]);
});

test("ready, createActor and membership hooks let the GM normalize once and preserve valid state", async t => {
  const f = fixture(t);
  const handlers = new Map();
  function register(event, callback) {
    handlers.set(event, [...handlers.get(event) ?? [], callback]);
  }
  globalThis.Hooks = { on: register, once: register, callAll() {} };
  registerGroupAssignmentsService();
  registerGroupProcedureService();
  game.actors = [f.group];
  game.users.activeGM = f.gm;
  async function deliver(user, event, ...args) {
    game.user = user;
    for (const handle of handlers.get(event)) await handle(...args);
  }
  for (const event of ["ready", "createActor"]) {
    delete f.state().assignments;
    delete f.state().procedure;
    const before = f.writes.length;
    await deliver(f.player, event, f.group);
    assert.equal(f.writes.length, before, event);
    await deliver(f.gm, event, f.group);
    assert.deepEqual(f.writes.slice(before).flatMap(Object.keys).sort(), [
      "flags.mk-shadowdark.group.assignments", "flags.mk-shadowdark.group.procedure",
    ]);
    await deliver(f.gm, event, f.group);
    assert.equal(f.writes.length, before + 2, event);
  }
  f.state().procedure.state = "combat";
  f.state().activeMembers = [];
  const membership = { "flags.mk-shadowdark.group.activeMembers": [] };
  const before = f.writes.length;
  await deliver(f.player, "updateActor", f.group, membership);
  assert.equal(f.writes.length, before);
  await deliver(f.gm, "updateActor", f.group, membership);
  await deliver(f.gm, "updateActor", f.group, membership);
  await deliver(f.gm, "createActor", f.group);
  assert.equal(f.writes.length, before + 1);
  assert.deepEqual(f.state().assignments.exploration.order, []);
  assert.equal(f.state().procedure.state, "combat");
});

test("transport deduplication retains recent IDs and bounds long-running worlds", () => {
  let time = 0;
  const cache = new TravelMessageCache({ limit: 3, ttl: 10, now: () => time });
  for (const id of ["a", "b", "c", "d"]) cache.add(id);
  assert.equal(cache.size, 3);
  assert.equal(cache.has("a"), false);
  assert.equal(cache.has("d"), true);
  time = 10;
  assert.equal(cache.has("d"), false);
  assert.equal(cache.size, 0);
  for (let i = 0; i < 10_000; i++) cache.add(String(i));
  assert.equal(cache.size, 3);
});

test("rejected chat traffic cannot evict recent authorized travel updates", async t => {
  const { gm, player, request } = fixture(t);
  let updates = 0;
  const previousDocument = globalThis.document;
  globalThis.document = { getElementById() { updates++; return null; } };
  t.after(() => {
    globalThis.document = previousDocument;
    travelPromptChatMessagesSeen.clear();
  });
  const deliver = (id, author, data) => handleTravelPromptChatMessage({ id, author, getFlag: () => data });
  const update = { action: "updateTravelRolls", payload: { promptId: "journey" } };
  await deliver("keep", gm, update);
  for (let i = 0; i <= 1000; i++) {
    await deliver(`unknown-${i}`, gm, { action: "unknown" });
    await deliver(`restricted-${i}`, player, update);
  }
  await deliver("wrong-author", player, { ...request, action: "playerTravelRoll", userId: gm.id });
  await deliver("inactive-prompt", player, { ...request, action: "playerTravelRoll" });
  await deliver("keep", gm, update);
  assert.equal(updates, 1);
  assert.equal(travelPromptChatMessagesSeen.size, 1);
  assert.ok(travelPromptChatMessagesSeen.has("keep"));
});

test("the chat fallback counts the author's assigned roll once across concurrent deliveries", async t => {
  const { gm, player, request, state, writes } = fixture(t);
  state().members.push("Actor.second");
  state().activeMembers.push("Actor.second");
  state().travel = { prompt: { id: "journey", active: true } };
  game.socket.emit = () => {};
  const previous = { document: globalThis.document, ChatMessage: globalThis.ChatMessage };
  globalThis.document = { getElementById: () => null };
  globalThis.ChatMessage = { getSpeaker: () => ({}), create: async () => null };
  t.mock.method(globalThis, "setTimeout", () => 0);
  t.after(() => { Object.assign(globalThis, previous); travelPromptChatMessagesSeen.clear(); });
  const deliver = userId => handleTravelPromptChatMessage({
    id: "roll", author: player,
    getFlag: () => ({ ...request, action: "playerTravelRoll", promptId: "journey", userId, successCount: 1 }),
  });
  await deliver(gm.id);
  assert.equal(writes.length, 0);
  assert.equal(travelPromptChatMessagesSeen.has("roll"), false);
  await Promise.all([deliver(player.id), deliver(player.id)]);
  assert.equal(writes.length, 1);
  assert.equal(state().travel.prompt.results.lookout.successes, 1);
  assert.ok(travelPromptChatMessagesSeen.has("roll"));
});

test("actor creation uses module translations with escaped labels and readable fallbacks", t => {
  fixture(t);
  const english = JSON.parse(readFileSync(new URL("../lang/en.json", import.meta.url), "utf8"));
  game.folders = [{ id: "folder", type: "Actor", name: "<Campaign>" }];
  game.i18n = { localize: key => english[key] ?? key };
  assert.equal(getDefaultActorName("Group"), "New Group");
  game.i18n.localize = key => key.endsWith(".folder") ? "<Translated Folder>" : key;
  assert.match(buildActorCreateDialogContent(), /&lt;Translated Folder&gt;/);
  assert.match(buildActorCreateDialogContent(), /&lt;Campaign&gt;/);
  delete globalThis.CONFIG;
  delete globalThis.game;
  assert.doesNotThrow(() => buildActorCreateDialogContent());
});

test("registration safely defers absent APIs and retries a partial failure without duplicate stages", t => {
  assert.equal(groupEntry.registerGroupSheet(), false);
  assert.equal(groupEntry.MKGroupSheet, undefined);
  fixture(t);
  assert.equal(registerGroupSheet(), false);
  const hooks = new Map();
  const sheets = [];
  let socketCount = 0;
  let fail = true;
  game.socket.on = () => { socketCount++; };
  globalThis.CONFIG = { Actor: { dataModels: {} } };
  globalThis.Actor = { createDialog() {} };
  globalThis.Dialog = { wait() {} };
  foundry.documents = { collections: { Actors: { registerSheet: (...args) => sheets.push(args) } } };
  Hooks.on = (name, callback) => {
    if (name === "createItem" && fail) { fail = false; throw new Error("transient hook failure"); }
    hooks.set(name, [...(hooks.get(name) ?? []), callback]);
  };
  Hooks.once = Hooks.on;
  assert.equal(registerGroupSheet(), false);
  foundry.appv1 = { sheets: { ActorSheet: class NativeActorSheet {} } };
  assert.equal(registerGroupSheet(), false);
  assert.deepEqual(sheets, []);
  foundry.abstract = { TypeDataModel: class NativeDataModel {} };
  assert.throws(() => registerGroupSheet(), /transient hook failure/);
  assert.equal(registerGroupSheet(), true);
  assert.equal(registerGroupSheet(), true);
  assert.equal(sheets.length, 3);
  assert.equal(groupEntry.MKGroupSheet, sheets[1][1]);
  for (const [, Sheet] of sheets) assert.ok(Sheet.prototype instanceof foundry.appv1.sheets.ActorSheet);
  assert.ok(CONFIG.Actor.dataModels["mk-shadowdark.bastion"].prototype instanceof foundry.abstract.TypeDataModel);
  assert.equal(socketCount, 1);
  for (const callbacks of hooks.values()) assert.equal(callbacks.length, 1);
});
