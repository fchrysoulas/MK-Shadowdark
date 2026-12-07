import test from "node:test";
import assert from "node:assert/strict";
import { buildRenderMembers } from "../scripts/group-sheet/render-members.js";
import { buildActivities, getGroupData } from "../scripts/group-sheet/activities.js";

test("six members resolve and load classes once per render with bounded concurrency and fresh results", async t => {
  const previous = { game: globalThis.game, foundry: globalThis.foundry, CONFIG: globalThis.CONFIG, fromUuid: globalThis.fromUuid };
  t.after(() => Object.assign(globalThis, previous));
  globalThis.game = { user: { isGM: true }, settings: { settings: new Map() } };
  globalThis.foundry = { utils: { deepClone: structuredClone } };
  globalThis.CONFIG = {};
  let resolutions = 0, classes = 0, inFlight = 0, peak = 0;
  const actors = Array.from({ length: 6 }, (_, index) => ({
    uuid: `Actor.${index}`, id: String(index), documentName: "Actor", name: `Member ${index}`, type: "Player", items: [],
    system: { attributes: { hp: { value: 5, max: 10 } } },
    async getClass() {
      classes++; inFlight++; peak = Math.max(peak, inFlight);
      await new Promise(resolve => setImmediate(resolve)); inFlight--;
      return { name: this.className ?? "Fighter" };
    },
  }));
  globalThis.fromUuid = async uuid => { resolutions++; return actors.find(actor => actor.uuid === uuid); };
  const uuids = actors.map(actor => actor.uuid);
  const state = getGroupData({ getFlag: () => ({ members: uuids, activeMembers: uuids,
    camping: { activities: { keepWatch: { actorUuids: uuids } } },
    travel: { activities: { lookout: { actorUuids: uuids } } } }) });
  const first = await buildRenderMembers(uuids);
  const camping = await buildActivities(state, first.members, "camping");
  const travel = await buildActivities(state, first.members, "travel");
  assert.equal(resolutions, 6);
  assert.equal(classes, 6);
  assert.ok(peak > 1 && peak <= 4);
  assert.deepEqual(first.members.map(member => member.uuid), uuids);
  assert.equal(camping.flatMap(activity => activity.assigned).length, 6);
  assert.equal(travel.flatMap(activity => activity.assigned).length, 6);
  actors[0].className = "Wizard";
  actors[0].system.attributes.hp.value = 2;
  const second = await buildRenderMembers(uuids);
  assert.equal(second.members[0].className, "Wizard");
  assert.equal(second.members[0].hp.value, 2);
  assert.equal(resolutions, 12);
  assert.equal(classes, 12);
});
