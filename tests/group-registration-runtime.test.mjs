import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { TravelMessageCache, queueTravelMutation } from "../scripts/group-sheet/state.js";
import { ensureGroupAssignments, setMarchingOrder } from "../scripts/group-sheet/assignments.js";
import { ensureGroupProcedureState, setGroupProcedureState } from "../scripts/group-sheet/procedure.js";

globalThis.foundry = { appv1: { sheets: { ActorSheet: class {} } }, abstract: { TypeDataModel: class {} },
  utils: { deepClone: structuredClone } };
const { handleTravelAssignmentSocketRequest } = await import("../scripts/group-sheet/transport.js");
const { registerGroupSheet } = await import("../scripts/group-sheet/registration.js");
const { buildActorCreateDialogContent, getDefaultActorName } = await import("../scripts/group-sheet/actor-create-dialog.js");

function fixture(t) {
  const previous = Object.fromEntries(["game", "ui", "Hooks", "CONFIG", "Actor", "Dialog", "fromUuid"]
    .map(key => [key, globalThis[key]]));
  t.after(() => Object.assign(globalThis, previous));
  const gm = { id: "a", isGM: true, active: true };
  const second = { id: "b", isGM: true, active: true };
  const player = { id: "p", isGM: false, active: true };
  const users = new Map([gm, second, player].map(user => [user.id, user]));
  users[Symbol.iterator] = function* () { yield* this.values(); };
  globalThis.game = { user: gm, users, settings: { settings: new Map() }, actors: [], socket: { on() {} } };
  globalThis.ui = { notifications: { warn() {} } };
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
  return { gm, second, player, group, request, writes, state: () => state,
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

test("only the elected GM normalizes automatically while either GM can use manual controls", async t => {
  const f = fixture(t);
  for (const ensure of [ensureGroupAssignments, ensureGroupProcedureState]) {
    assert.equal(await ensure(f.group, { user: f.second }), false);
    f.gm.active = false;
    f.second.active = false;
    assert.equal(await ensure(f.group), false);
    f.gm.active = true;
    assert.equal(await ensure(f.group), true);
    assert.equal(await ensure(f.group), false);
  }
  const count = f.writes.length;
  await setGroupProcedureState(f.group, "exploration", { user: f.second });
  await setMarchingOrder(f.group, ["Actor.member"], { user: f.second });
  assert.equal(f.writes.length, count + 1);
  f.gm.active = false;
  f.second.active = true;
  delete f.state().procedure;
  assert.equal(await ensureGroupProcedureState(f.group, { user: f.second }), true);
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

test("automatic normalization honors Foundry's elected active GM before the deterministic fallback", async t => {
  const f = fixture(t);
  game.users.activeGM = f.second;
  assert.equal(await ensureGroupAssignments(f.group), false);
  assert.equal(await ensureGroupProcedureState(f.group), false);
  game.user = f.second;
  assert.equal(await ensureGroupAssignments(f.group), true);
  assert.equal(await ensureGroupProcedureState(f.group), true);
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
  assert.throws(() => registerGroupSheet(), /transient hook failure/);
  assert.equal(registerGroupSheet(), true);
  assert.equal(registerGroupSheet(), true);
  assert.equal(sheets.length, 2);
  assert.equal(socketCount, 1);
  for (const callbacks of hooks.values()) assert.equal(callbacks.length, 1);
});
