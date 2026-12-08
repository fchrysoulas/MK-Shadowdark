import test from "node:test";
import assert from "node:assert/strict";
import { getGroupSheetClass } from "../scripts/group-sheet/sheet.js";

function fixture() {
  const member = { documentName: "Actor", uuid: "Actor.scout", name: "Scout", isOwner: true };
  const gm = { id: "gm", active: true, isGM: true };
  const player = { id: "player", active: true };
  const messages = [], packets = [], writes = [], warnings = [];
  let state = { members: [member.uuid], camping: { activities: { cook: { actorUuids: [member.uuid] } } } };
  globalThis.foundry = { utils: { deepClone: structuredClone }, appv1: { sheets: { ActorSheet: class {
    constructor(actor) { this.actor = actor; }
    render() {}
  } } } };
  globalThis.game = { user: gm, users: [gm, player], socket: { emit: (...args) => packets.push(args) } };
  globalThis.ui = { notifications: { warn: text => warnings.push(text) } };
  globalThis.fromUuid = async uuid => uuid === member.uuid ? member : null;
  const actor = {
    uuid: "Actor.group", getFlag: () => state,
    async setFlag(scope, key, value) {
      assert.deepEqual([scope, key], ["mk-shadowdark", "group"]);
      writes.push(value);
      state = value;
    },
  };
  const Sheet = getGroupSheetClass();
  return { sheet: new Sheet(actor), member, gm, player, packets, writes, warnings, messages, state: () => state };
}

test("the sheet broadcasts the saved manual roll prompt over socket and chat, then resets travel", async t => {
  const f = fixture();
  const wrap = { dataset: {}, classList: { add() {} }, querySelector: () => null, querySelectorAll: () => [] };
  globalThis.document = { getElementById: () => null, createElement: () => wrap, body: { appendChild() {} } };
  globalThis.requestAnimationFrame = () => {};
  globalThis.ChatMessage = { getSpeaker: () => ({}), create: async data => { f.messages.push(data); return {}; } };
  t.mock.method(globalThis, "setTimeout", () => 0);
  const event = { preventDefault() {}, currentTarget: { dataset: { activityKind: "travel" } } };
  await f.sheet._onStartTravelRolls(event);
  const [[channel, packet]] = f.packets;
  assert.equal(channel, "module.mk-shadowdark");
  assert.equal(packet.action, "promptTravelRolls");
  assert.deepEqual(packet.payload.assignments.map(a => [a.actorUuid, a.activityKey]), [[f.member.uuid, "lookout"]]);
  assert.equal(packet.payload.promptId, f.state().travel.prompt.id);
  assert.match(wrap.innerHTML, /travel-prompt-player-roll/);
  assert.equal(f.messages.length, 1);
  const fallback = f.messages[0].flags["mk-shadowdark"].groupSheetTravelPrompt;
  assert.equal(fallback.action, packet.action);
  assert.deepEqual(fallback.payload, packet.payload);
  const camping = structuredClone(f.state().camping);
  assert.deepEqual(camping.activities.cook.actorUuids, [f.member.uuid]);
  await f.sheet._onResetTravel(event);
  assert.equal(f.state().travel.prompt.active, false);
  assert.deepEqual(f.state().camping, camping);
  assert.equal(f.writes.length, 2);
});

test("a player requests an assignment from the active GM and cannot reset the party's tasks", async () => {
  const f = fixture();
  game.user = f.player;
  assert.equal(await f.sheet._requestTravelActivityMember("travel", "lookout", f.member.uuid, true), true);
  assert.deepEqual(f.packets, [["module.mk-shadowdark", {
    feature: "groupSheet", action: "assignTravelActivity", groupActorUuid: "Actor.group",
    activityKind: "travel", activityKey: "lookout", actorUuid: f.member.uuid, assigned: true, userId: f.player.id,
  }]]);
  f.gm.active = false;
  assert.equal(await f.sheet._requestTravelActivityMember("travel", "lookout", f.member.uuid, false), false);
  await f.sheet._onResetTravel({ preventDefault() {}, currentTarget: { dataset: { activityKind: "travel" } } });
  assert.match(f.warnings.at(-1), /Only the GM/);
  assert.equal(f.packets.length, 1);
  assert.deepEqual(f.writes, []);
});
