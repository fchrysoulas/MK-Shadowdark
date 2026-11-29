import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  MODULE_ID, BATTLE_FLAG, normalizeBattle, applyBattleCommand, snapshotWarband,
  hexLayout, hexPosition, hexDistance, validCell, projectBattlePoint, battleCellAtPoint, battlePath, cellKey, normalizeTerrain,
} from "../scripts/land-battle/model.js";
import { LandBattleService } from "../scripts/land-battle/service.js";

const npc = {
  documentName: "Actor", type: "NPC", uuid: "Actor.company", name: "Iron Company", img: "company.webp",
  system: { attributes: { hp: { value: 12, max: 16 }, ac: { value: 14 } }, level: { value: 3 } },
};
function unit(id, column = 0, row = 0, extra = {}) {
  return { ...snapshotWarband(npc, { id }), position: column === null ? null : { column, row }, ...extra };
}
function fails(key, fn) { assert.throws(fn, error => error.key === key); }

test("battle normalization preserves one unit per hex and moves invalid placements to reserves", () => {
  const raw = {
    columns: Infinity, rows: -1, round: null,
    units: [null, unit("first"), unit("duplicate-position"), unit("outside", -1, 0), unit("first", 1, 0), unit("overheal", 2, 2, { hp: 90 })],
    log: Array.from({ length: 80 }, (_, index) => ({ type: "result", note: String(index) })),
  };
  const state = normalizeBattle(raw);
  assert.equal(state.columns, 10);
  assert.equal(state.rows, 8);
  assert.equal(state.round, 1);
  assert.equal(state.units.length, 4);
  assert.deepEqual(state.units.map(entry => entry.position), [{ column: 0, row: 0 }, null, null, { column: 2, row: 2 }]);
  assert.equal(state.units.at(-1).hp, 16);
  assert.equal(state.log.length, 60);
  assert.equal(state.log[0].note, "20");
  assert.deepEqual(normalizeBattle(state), state);
});

test("terrain commands persist textures independently of units, validate paths, and prune resized maps", () => {
  const brush = { type: "hills", img: "worlds/campaign/hills.png", layout: "hexTile" };
  const initial = normalizeBattle({ round: 3, units: [unit("a", 1, 1)] });
  assert.deepEqual(initial.terrain, []);
  const painted = applyBattleCommand(initial, { type: "terrain", position: { column: 1, row: 1 }, terrain: brush });
  assert.deepEqual(painted.terrain, [{ column: 1, row: 1, ...brush }]);
  assert.deepEqual(painted.units, initial.units);
  assert.equal(painted.round, 3);
  assert.deepEqual(painted.log, initial.log);
  assert.deepEqual(initial.terrain, []);
  const filled = applyBattleCommand(painted, { type: "terrainFill", terrain: brush });
  assert.equal(filled.terrain.length, 80);
  assert.deepEqual(filled.units, initial.units);
  const erased = applyBattleCommand(filled, { type: "terrain", position: { column: 1, row: 1 }, terrain: null });
  assert.equal(erased.terrain.length, 79);
  assert.ok(!erased.terrain.some(entry => cellKey(entry) === "1,1"));
  const resized = applyBattleCommand(erased, { type: "configure", columns: 4, rows: 4 });
  assert.equal(resized.terrain.length, 15);
  assert.ok(resized.terrain.every(entry => validCell(entry, resized)));
  assert.deepEqual(normalizeBattle(resized), resized);
  assert.deepEqual(normalizeTerrain({ ...brush, img: "https://example.com/tile.png" }).img, "https://example.com/tile.png");
  for (const img of ["file:///C:/Downloads/tile.png", "C:\\Downloads\\tile.png", "javascript:alert(1)", "data:image/png;base64,abc", "bad\npath", "x".repeat(2049), null]) {
    fails("invalidTerrain", () => applyBattleCommand(initial, { type: "terrain", position: { column: 0, row: 0 }, terrain: { ...brush, img } }));
  }
  fails("outside", () => applyBattleCommand(initial, { type: "terrain", position: { column: -1, row: 0 }, terrain: brush }));
  fails("invalidTerrain", () => applyBattleCommand(initial, { type: "terrainFill", terrain: { ...brush, type: "unknown" } }));
  const normalized = normalizeBattle({ terrain: [painted.terrain[0], painted.terrain[0], { ...brush, column: 100, row: 1 }, { ...brush, column: 1, row: 2, layout: "unknown" }] });
  assert.deepEqual(normalized.terrain, painted.terrain);
});

test("terrain presets reference packaged, unchanged-size PNG tiles and retain source attribution", async () => {
  const manifest = JSON.parse(await readFile(new URL("../module.json", import.meta.url), "utf8"));
  const presets = manifest.flags[MODULE_ID].landBattleTerrain;
  assert.equal(presets.length, 8);
  assert.equal(new Set(presets.map(entry => entry.id)).size, presets.length);
  for (const preset of presets) {
    assert.ok(normalizeTerrain(preset));
    assert.ok(preset.img.startsWith(`modules/${MODULE_ID}/assets/land-battle/terrain/`));
    const path = preset.img.slice(`modules/${MODULE_ID}/`.length);
    const png = await readFile(new URL(`../${path}`, import.meta.url));
    assert.equal(png.subarray(1, 4).toString(), "PNG");
    assert.equal(png.readUInt32BE(16), 256);
    assert.equal(png.readUInt32BE(20), 384);
  }
  const attribution = await readFile(new URL("../assets/land-battle/terrain/ATTRIBUTION.md", import.meta.url), "utf8");
  assert.ok(attribution.includes("David Baumgart"));
});

test("odd-row hex geometry has six adjacent neighbors on both row parities", () => {
  for (const row of [2, 3]) {
    const origin = { column: 3, row };
    const neighbors = [];
    for (let r = row - 1; r <= row + 1; r++) for (let c = 2; c <= 4; c++) {
      if (hexDistance(origin, { column: c, row: r }) === 1) neighbors.push({ column: c, row: r });
    }
    assert.equal(neighbors.length, 6);
    for (const neighbor of neighbors) assert.equal(hexDistance(neighbor, origin), 1);
  }
  assert.equal(hexDistance({ column: 0, row: 0 }, { column: 0, row: 0 }), 0);
  assert.equal(hexDistance({ column: 0, row: 0 }, { column: 4, row: 4 }), 6);
  const layout = hexLayout(24, 24), last = hexPosition(23, 23);
  assert.ok(last.left + layout.hexWidth < layout.width);
  assert.ok(last.top + layout.hexHeight < layout.height);
  assert.equal(validCell({ column: 0.5, row: 1 }, normalizeBattle()), false);
});

test("terrain angles keep every corner in bounds and resolve projected hex centers correctly", () => {
  const matrix = css => css.slice(7, -1).split(",").map(Number);
  const project = ([a, b, c, d, tx, ty], [x, y]) => [a * x + c * y + tx, b * x + d * y + ty];
  for (const [columns, rows] of [[4, 4], [10, 8], [4, 24], [24, 4], [24, 24]]) {
    const topDown = hexLayout(columns, rows);
    assert.deepEqual(matrix(topDown.transform), [1, 0, 0, 1, 0, 0]);
    assert.equal(topDown.viewWidth, topDown.width);
    assert.equal(topDown.viewHeight, topDown.height);
    for (const angle of [0, 30, 55, 80]) {
      const view = hexLayout(columns, rows, angle);
      assert.ok(Math.abs(view.projection[3] - Math.cos(angle * Math.PI / 180)) < 1e-10);
      assert.ok(view.headroom >= 72);
      const forward = matrix(view.transform);
      for (const corner of [[0, 0], [view.width, 0], [0, view.height], [view.width, view.height]]) {
        const [x, y] = project(forward, corner);
        assert.ok(x >= -1e-8 && x <= view.viewWidth + 1e-8);
        assert.ok(y >= -1e-8 && y <= view.viewHeight + 1e-8);
      }
      for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++) {
        const origin = hexPosition(column, row);
        const center = { x: origin.left + view.hexWidth / 2, y: origin.top + view.hexHeight / 2 };
        const screen = projectBattlePoint(center, view);
        assert.deepEqual(battleCellAtPoint(screen, view, { columns, rows }), { column, row });
        const inset = projectBattlePoint({ x: center.x + 15, y: center.y - 10 }, view);
        assert.deepEqual(battleCellAtPoint(inset, view, { columns, rows }), { column, row });
      }
      assert.equal(battleCellAtPoint({ x: -10000, y: -10000 }, view, { columns, rows }), null);
    }
    const tilted = matrix(hexLayout(columns, rows, 55).transform);
    assert.equal(tilted[1], 0);
    assert.equal(tilted[2], 0);
    assert.ok(tilted[3] > 0.55 && tilted[3] < 0.6);
  }
});

test("configured hex sizes scale every terrain angle and preserve exact drop coordinates", () => {
  for (const hexSize of [48, 96, 144, 240]) for (const terrainAngle of [0, 30, 55, 80]) {
    const board = { columns: 10, rows: 8 };
    const layout = hexLayout(board.columns, board.rows, terrainAngle, hexSize);
    assert.equal(layout.hexHeight, hexSize);
    assert.equal(layout.hexRadius, hexSize / 2);
    assert.equal(layout.unitScale, hexSize / 96);
    for (let row = 0; row < board.rows; row++) for (let column = 0; column < board.columns; column++) {
      const origin = hexPosition(column, row, hexSize);
      const center = { x: origin.left + layout.hexWidth / 2, y: origin.top + layout.hexHeight / 2 };
      assert.deepEqual(battleCellAtPoint(projectBattlePoint(center, layout), layout, board), { column, row });
      assert.ok(origin.left + layout.hexWidth <= layout.width);
      assert.ok(origin.top + layout.hexHeight <= layout.height);
    }
  }
});

test("movement paths use adjacent hexes, take shortest open routes and reject blocked passages", () => {
  for (const row of [2, 3]) {
    const board = normalizeBattle({ units: [unit("a", 2, row)] });
    const from = board.units[0].position, to = { column: 7, row: row + 1 };
    const direct = battlePath(board, from, to, "a");
    assert.equal(direct.length - 1, hexDistance(from, to));
    const barrier = Array.from({ length: 6 }, (_, index) => unit(`wall-${index}`, 4, index));
    board.units.push(...barrier);
    const detour = battlePath(board, from, to, "a");
    assert.deepEqual(detour[0], from);
    assert.deepEqual(detour.at(-1), to);
    assert.ok(detour.length > direct.length);
    for (let index = 1; index < detour.length; index++) {
      assert.equal(hexDistance(detour[index - 1], detour[index]), 1);
      assert.ok(!barrier.some(blocker => cellKey(blocker.position) === cellKey(detour[index])));
    }
    board.units.push(unit("wall-6", 4, 6), unit("wall-7", 4, 7));
    assert.equal(battlePath(board, from, to, "a"), null);
    const original = structuredClone(board);
    fails("blockedPath", () => applyBattleCommand(board, { type: "move", unitId: "a", from, position: to }));
    assert.deepEqual(board, original);
    assert.equal(battlePath(board, from, { column: 4, row: 0 }, "a"), null);
    assert.equal(battlePath(board, from, { column: -1, row: 0 }, "a"), null);
    assert.deepEqual(battlePath(board, from, from, "a"), [from]);
  }
});

test("hex size defaults migrate safely and configuration preserves placements, HP and round state", () => {
  const initial = normalizeBattle({ round: 3, units: [unit("a", 3, 4)] });
  assert.equal(initial.hexSize, 96);
  const configure = { type: "configure", name: initial.name, columns: initial.columns, rows: initial.rows };
  const resized = applyBattleCommand(initial, { ...configure, hexSize: "144" });
  assert.equal(resized.hexSize, 144);
  assert.deepEqual(resized.units, initial.units);
  assert.deepEqual(resized.log, initial.log);
  assert.equal(resized.round, initial.round);
  assert.equal(applyBattleCommand(resized, configure).hexSize, 144);
  assert.equal(applyBattleCommand(resized, { type: "nextRound" }).hexSize, 144);
  for (const hexSize of [0, 47, 241, 95.5, "", "invalid", NaN, null]) {
    fails("invalidHexSize", () => applyBattleCommand(initial, { ...configure, hexSize }));
    assert.equal(normalizeBattle({ hexSize }).hexSize, 96);
  }
});

test("token scale defaults safely and persists independently of grid size and battle state", () => {
  const initial = normalizeBattle({ hexSize: 144, round: 3, units: [unit("a", 3, 4)] });
  const original = structuredClone(initial);
  assert.equal(initial.tokenScale, 100);
  const configure = { type: "configure", name: initial.name, columns: initial.columns, rows: initial.rows };
  for (const tokenScale of [25, 100, 175, 200]) {
    const scaled = applyBattleCommand(initial, { ...configure, tokenScale: String(tokenScale) });
    assert.equal(scaled.tokenScale, tokenScale);
    assert.equal(scaled.hexSize, initial.hexSize);
    assert.deepEqual(scaled.units, initial.units);
    assert.deepEqual(scaled.log, initial.log);
    assert.equal(scaled.round, initial.round);
    assert.equal(applyBattleCommand(scaled, { ...configure, hexSize: 48 }).tokenScale, tokenScale);
    assert.equal(applyBattleCommand(scaled, { type: "nextRound" }).tokenScale, tokenScale);
  }
  for (const tokenScale of [0, 24, 201, 99.5, "", "invalid", NaN, Infinity, null]) {
    fails("invalidTokenScale", () => applyBattleCommand(initial, { ...configure, tokenScale }));
    assert.equal(normalizeBattle({ tokenScale }).tokenScale, 100);
  }
  assert.deepEqual(initial, original);
});

test("terrain angle defaults to top-down and saves without changing tiles, unit state or scale", () => {
  const terrain = [{ column: 0, row: 0, type: "hills", img: "worlds/campaign/hills.png", layout: "hexTile" }];
  const initial = normalizeBattle({ hexSize: 144, tokenScale: 175, round: 3, terrain, units: [unit("a", 3, 4)] });
  assert.equal(initial.terrainAngle, 0);
  const original = structuredClone(initial);
  const configure = { type: "configure", name: initial.name, columns: initial.columns, rows: initial.rows };
  for (const terrainAngle of [0, 30, 55, 80]) {
    const tilted = applyBattleCommand(initial, { ...configure, terrainAngle: String(terrainAngle) });
    assert.equal(tilted.terrainAngle, terrainAngle);
    assert.equal(tilted.hexSize, initial.hexSize);
    assert.equal(tilted.tokenScale, initial.tokenScale);
    assert.equal(tilted.round, initial.round);
    assert.deepEqual(tilted.units, initial.units);
    assert.deepEqual(tilted.terrain, initial.terrain);
    assert.equal(applyBattleCommand(tilted, configure).terrainAngle, terrainAngle);
    assert.equal(applyBattleCommand(tilted, { type: "nextRound" }).terrainAngle, terrainAngle);
  }
  for (const terrainAngle of [-1, 81, 30.5, "", "invalid", NaN, Infinity, null]) {
    fails("invalidTerrainAngle", () => applyBattleCommand(initial, { ...configure, terrainAngle }));
    assert.equal(normalizeBattle({ terrainAngle }).terrainAngle, 0);
  }
  assert.deepEqual(initial, original);
});

test("unit drops, moves, stale drags, reserves and resizing enforce occupancy without mutating input", () => {
  const initial = normalizeBattle({ units: [unit("a"), unit("b", 1, 0)] });
  const copy = structuredClone(initial);
  fails("occupied", () => applyBattleCommand(initial, { type: "move", unitId: "a", from: unit("a").position, position: { column: 1, row: 0 } }));
  fails("occupied", () => applyBattleCommand(initial, { type: "add", unit: unit("c"), position: { column: 0, row: 0 } }));
  fails("outside", () => applyBattleCommand(initial, { type: "move", unitId: "a", from: { column: 0, row: 0 }, position: { column: 24, row: 0 } }));
  const moved = applyBattleCommand(initial, { type: "move", unitId: "a", from: { row: 0, column: 0 }, position: { column: 6, row: 3 } });
  fails("staleMove", () => applyBattleCommand(moved, { type: "move", unitId: "a", from: { column: 0, row: 0 }, position: { column: 2, row: 0 } }));
  fails("resizeOccupied", () => applyBattleCommand(moved, { type: "configure", rows: 4, columns: 4 }));
  const reserve = applyBattleCommand(moved, { type: "move", unitId: "a", from: { column: 6, row: 3 }, position: null });
  const resized = applyBattleCommand(reserve, { type: "configure", name: "Gate siege", rows: 4, columns: 4 });
  assert.equal(resized.name, "Gate siege");
  assert.equal(resized.units[0].position, null);
  assert.equal(resized.revision, 3);
  assert.deepEqual(initial, copy);
});

test("multiple warband deployments keep their own HP and leave their NPC untouched", () => {
  const original = structuredClone(npc);
  const state = normalizeBattle({ units: [unit("a"), unit("b", 1, 0)] });
  const changed = applyBattleCommand(state, { type: "update", unitId: "a", patch: { hp: 5, maxHp: 10, name: "First company", side: "enemies" } });
  assert.equal(changed.units[0].hp, 5);
  assert.equal(changed.units[1].hp, 12);
  assert.equal(changed.units[1].actorUuid, changed.units[0].actorUuid);
  assert.deepEqual(npc, original);
  for (const patch of [{ hp: -1 }, { hp: "" }, { maxHp: 0 }, { ac: "NaN" }, { hp: 1.5 }, { status: "arbitrary" }]) {
    fails(patch.status ? "invalidUnit" : "invalidStats", () => applyBattleCommand(state, { type: "update", unitId: "a", patch }));
  }
  fails("npcOnly", () => snapshotWarband({ ...npc, type: "Player" }, { id: "pc" }));
  const withToken = { ...npc, prototypeToken: { texture: { src: "army-miniature.webp" } } };
  assert.equal(snapshotWarband(withToken, { id: "token-art" }).img, "army-miniature.webp");
  assert.equal(snapshotWarband(npc, { id: "portrait-art" }).img, npc.img);
});

test("recorded warband results clamp damage, preserve action state, and carry routing across rounds", () => {
  const state = normalizeBattle({ units: [unit("a"), unit("b", 1, 0, { side: "enemies", status: "spent" })] });
  const hit = applyBattleCommand(state, { type: "result", unitId: "a", targetId: "b", damage: 3, targetStatus: "unchanged", note: "Warband attack" });
  assert.equal(hit.units[0].status, "spent");
  assert.equal(hit.units[1].hp, 9);
  assert.equal(hit.units[1].status, "spent");
  const rout = applyBattleCommand(hit, { type: "result", unitId: "a", targetId: "b", damage: 0, targetStatus: "routed" });
  const next = applyBattleCommand(rout, { type: "nextRound" });
  assert.equal(next.round, 2);
  assert.equal(next.units[0].status, "ready");
  assert.equal(next.units[1].status, "routed");
  assert.equal(next.units[1].hp, 9);
  const defeated = applyBattleCommand(next, { type: "result", unitId: "a", targetId: "b", damage: 99, targetStatus: "unchanged" });
  assert.equal(defeated.units[1].hp, 0);
  fails("invalidEngagement", () => applyBattleCommand(defeated, { type: "result", unitId: "a", targetId: "b", damage: 1, targetStatus: "unchanged" }));
  fails("invalidEngagement", () => applyBattleCommand(state, { type: "result", unitId: "a", targetId: "a", damage: 1, targetStatus: "unchanged" }));
  assert.equal(hit.log[0].note, "Warband attack");
});

function serviceHarness() {
  const user = { id: "gm", isGM: true, active: true };
  const users = new Map([[user.id, user], ["otherGM", { id: "otherGM", isGM: true, active: true }], ["player", { id: "player", isGM: false, active: true }]]);
  users.activeGM = user;
  const flags = new Map();
  const writes = [], emitted = [];
  const scenes = new Map(["field", "other"].map(id => [id, {
    id, name: id, getFlag(scope, key) { assert.equal(scope, MODULE_ID); assert.equal(key, BATTLE_FLAG); return flags.get(id); },
    async setFlag(scope, key, value) { assert.equal(scope, MODULE_ID); assert.equal(key, BATTLE_FLAG); await Promise.resolve(); flags.set(id, value); writes.push(id); },
  }]));
  let serial = 0;
  const env = {
    game: { user, users, scenes, socket: { emit: (channel, message) => emitted.push({ channel, message }), on() {} } },
    foundry: { utils: { randomID: () => `id${++serial}` } },
    fromUuid: async uuid => uuid === npc.uuid ? npc : { documentName: "Token", actor: npc },
    setTimeout, clearTimeout,
  };
  const service = new LandBattleService(env);
  return { service, env, user, users, scenes, flags, writes, emitted };
}

test("active GM queues simultaneous drops, rechecks occupancy and preserves independent Scene states", async () => {
  const f = serviceHarness();
  const request = scene => f.service.execute(scene, { type: "addActor", actorUuid: npc.uuid, position: { column: 0, row: 0 } });
  const results = await Promise.allSettled([request("field"), request("field"), request("other")]);
  assert.equal(results[0].status, "fulfilled");
  assert.equal(results[1].reason.key, "occupied");
  assert.equal(results[2].status, "fulfilled");
  assert.equal(f.flags.get("field").units.length, 1);
  assert.equal(f.flags.get("other").units.length, 1);
  assert.equal(f.writes.length, 2);
  const moved = f.flags.get("field").units[0];
  await f.service.execute("field", { type: "move", unitId: moved.id, from: moved.position, position: { column: 1, row: 1 } });
  assert.equal(f.flags.get("field").revision, 2);
  await f.service.execute("field", { type: "configure", columns: 10, rows: 8, hexSize: 160, tokenScale: "150" });
  assert.equal(f.service.read(f.scenes.get("field")).hexSize, 160);
  assert.equal(f.service.read(f.scenes.get("field")).tokenScale, 150);
  assert.equal(f.service.read(f.scenes.get("other")).hexSize, 96);
  assert.equal(f.service.read(f.scenes.get("other")).tokenScale, 100);
});

test("service refuses player writes, unresolved unit injection, missing Scenes and authority changes", async () => {
  const f = serviceHarness();
  f.env.game.user = f.users.get("player");
  await assert.rejects(f.service.execute("field", { type: "nextRound" }), error => error.key === "gmOnly");
  f.env.game.user = f.user;
  await assert.rejects(f.service.execute("field", { type: "add", unit: unit("forged") }), error => error.key === "npcOnly");
  await assert.rejects(f.service.execute("missing", { type: "nextRound" }), error => error.key === "needScene");
  const waiting = f.service.execute("field", { type: "nextRound" });
  f.users.activeGM = f.users.get("otherGM");
  await assert.rejects(waiting, error => error.key === "needGM");
  assert.equal(f.writes.length, 0);
});

test("concurrent terrain paints preserve other cells and remain GM-only and Scene-specific", async () => {
  const f = serviceHarness();
  const terrain = { type: "forest", img: "worlds/campaign/forest.png", layout: "hexTile" };
  await Promise.all([
    f.service.execute("field", { type: "terrain", position: { column: 0, row: 0 }, terrain }),
    f.service.execute("field", { type: "terrain", position: { column: 1, row: 0 }, terrain }),
  ]);
  assert.equal(f.service.read(f.scenes.get("field")).terrain.length, 2);
  assert.equal(f.service.read(f.scenes.get("other")).terrain.length, 0);
  f.env.game.user = f.users.get("player");
  await assert.rejects(f.service.execute("field", { type: "terrainFill", terrain }), error => error.key === "gmOnly");
});

test("remote GM requests acknowledge once and socket replays cannot apply damage twice", async () => {
  const f = serviceHarness();
  const message = { kind: "landBattle", action: "command", requestId: "one", sceneId: "field", userId: "otherGM", command: { type: "nextRound" } };
  await Promise.all([f.service.onMessage(message), f.service.onMessage(message)]);
  assert.equal(f.flags.get("field").round, 2);
  assert.equal(f.writes.length, 1);
  const refused = { ...message, requestId: "two", userId: "player" };
  await f.service.onMessage(refused);
  assert.equal(f.emitted.at(-1).message.error, "gmOnly");
  f.env.game.user = f.users.get("otherGM");
  const pending = f.service.execute("field", { type: "nextRound" });
  const requestId = f.emitted.at(-1).message.requestId;
  await f.service.onMessage({ kind: "landBattle", action: "ack", requestId, userId: "player" });
  assert.equal(f.service.pending.size, 1);
  await f.service.onMessage({ kind: "landBattle", action: "ack", requestId, userId: "gm" });
  await pending;
  assert.equal(f.service.pending.size, 0);
});

class FakeApplication {
  constructor(options) { this.options = options; }
  async render() { this.renders = (this.renders ?? 0) + 1; this.rendered = true; }
}
globalThis.foundry = { applications: { api: { ApplicationV2: FakeApplication, HandlebarsApplicationMixin: base => base } } };
const { LandBattleApplication, battleLabel } = await import("../scripts/land-battle/application.js");
const { registerLandBattle } = await import("../scripts/land-battle/land-battle.js");

test("recorded actions preserve routing and reject results from an earlier round", () => {
  const initial = normalizeBattle({ units: [unit("a", 0, 0, { status: "routed" }), unit("enemy", 1, 0, { side: "enemies" })] });
  const command = { type: "result", unitId: "a", targetId: "enemy", damage: 3, targetStatus: "unchanged", round: "1" };
  const result = applyBattleCommand(initial, command);
  assert.equal(result.units[0].status, "routed");
  assert.equal(result.units[1].hp, initial.units[1].hp - 3);
  const next = applyBattleCommand(result, { type: "nextRound" });
  assert.equal(next.units[0].status, "routed");
  const original = structuredClone(next);
  fails("staleRound", () => applyBattleCommand(next, command));
  assert.deepEqual(next, original);
  assert.equal(applyBattleCommand(next, { ...command, round: "2" }).units[1].hp, next.units[1].hp - 3);
});

test("panel choices survive board refreshes and keyboard selection restores focus without opening a sheet", async () => {
  globalThis.game = { user: { isGM: true } };
  const f = serviceHarness();
  f.flags.set("field", normalizeBattle({ units: [unit("a")] }));
  const app = new LandBattleApplication(f.scenes.get("field"), f.service);
  const listeners = new Map(), focused = [];
  const focusable = { dataset: { unitId: "a" }, focus: options => focused.push(options) };
  app.element = {
    addEventListener: (name, callback, options) => listeners.set(name, { callback, options }),
    querySelectorAll: selector => selector.includes(".mk-lb-reserve") ? [focusable] : [],
  };
  let opened = 0;
  app.openUnitSheet = async () => { opened++; };
  const target = { closest: selector => selector.includes(".mk-lb-hex[data-unit-id]") ? focusable : null };
  for (const timeStamp of [100, 200]) {
    await app.onClick({ type: "keydown", target, timeStamp });
    app._onRender(await app._prepareContext({}), {});
  }
  assert.equal(opened, 0);
  assert.deepEqual(focused, [{ preventScroll: true }, { preventScroll: true }]);
  assert.equal(listeners.get("toggle").options.capture, true);
  const toggle = (panel, open) => listeners.get("toggle").callback({ target: { dataset: { battlePanel: panel }, open } });
  toggle("setup", true);
  toggle("terrain", true);
  toggle("log", false);
  const context = await app._prepareContext({});
  assert.equal(context.setupOpen, true);
  assert.equal(context.terrainOpen, true);
  assert.equal(context.logOpen, false);
  app._onRender(context, {});
  app.terrainMode = "paint";
  toggle("terrain", false);
  assert.equal((await app._prepareContext({})).terrainOpen, false);
  assert.equal((await app._prepareContext({})).canMove, false);
  assert.equal(f.writes.length, 0);
});

test("battle window presents hexes and separate reserves, and form clicks do not replace the editor", async () => {
  globalThis.game = { user: { isGM: true }, i18n: { localize: key => key, format: key => key } };
  const f = serviceHarness();
  f.flags.set("field", { units: [unit("a"), unit("reserve", null), unit("enemy", 1, 0, { side: "enemies" })] });
  const app = new LandBattleApplication(f.scenes.get("field"), f.service);
  app.selectedId = "a";
  const data = await app._prepareContext({});
  assert.equal(data.cells.length, 80);
  assert.equal(data.reserves.length, 1);
  assert.equal(data.targets[0].id, "enemy");
  assert.equal(data.targets[0].distance, 1);
  assert.equal(data.miniatures.length, 2);
  assert.ok(data.miniatures[0].top <= data.miniatures[1].top);
  await app.onClick({ target: { closest: () => null } });
  assert.equal(app.renders, undefined);
  globalThis.game.user.isGM = false;
  assert.equal(await app.command({ type: "nextRound" }), false);
  assert.equal(f.writes.length, 0);
});

test("terrain angle is shared per Scene and ignores obsolete per-user view preferences", async () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  let storageReads = 0;
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem: () => { storageReads++; return "isometric"; },
  } });
  try {
    globalThis.game = { user: { id: "observer", isGM: false } };
    const f = serviceHarness();
    f.flags.set("field", normalizeBattle({ units: [unit("a")] }));
    const original = structuredClone(f.flags.get("field"));
    const app = new LandBattleApplication(f.scenes.get("field"), f.service);
    const topDown = await app._prepareContext({});
    assert.equal(topDown.board.terrainAngle, 0);
    await f.service.execute("field", { type: "configure", columns: 10, rows: 8, terrainAngle: "42" });
    const tilted = await app._prepareContext({});
    assert.equal(tilted.board.terrainAngle, 42);
    assert.deepEqual(tilted.cells, topDown.cells);
    assert.notEqual(tilted.layout.transform, topDown.layout.transform);
    assert.deepEqual(tilted.board.units, original.units);
    const otherViewer = new LandBattleApplication(f.scenes.get("field"), f.service);
    assert.equal((await otherViewer._prepareContext({})).board.terrainAngle, 42);
    assert.equal(f.service.read(f.scenes.get("other")).terrainAngle, 0);
    assert.equal(await app.command({ type: "configure", columns: 10, rows: 8, terrainAngle: 55 }), false);
    assert.equal(f.writes.length, 1);
    assert.equal(storageReads, 0);
  } finally {
    if (descriptor) Object.defineProperty(globalThis, "localStorage", descriptor);
    else delete globalThis.localStorage;
  }
});

test("clicks select deployed and reserve units but never move a selected unit onto empty hexes", async () => {
  globalThis.game = { user: { isGM: true } };
  const f = serviceHarness();
  f.flags.set("field", normalizeBattle({ units: [unit("a"), unit("reserve", null)] }));
  const original = structuredClone(f.flags.get("field"));
  const app = new LandBattleApplication(f.scenes.get("field"), f.service);
  for (const id of ["a", "reserve"]) {
    await app.onClick({ target: { closest: selector => selector.includes(".mk-lb-hex[data-unit-id]") ? { dataset: { unitId: id } } : null } });
    assert.equal(app.selectedId, id);
    await app.onClick({ target: { closest: selector => selector === ".mk-lb-hex" ? { dataset: { column: "3", row: "3" } } : null } });
    assert.deepEqual(f.flags.get("field"), original);
    assert.equal(f.writes.length, 0);
  }
});

test("double-clicking opens the clicked NPC sheet across selection renders, subject to actor permissions", async () => {
  const originalFromUuid = globalThis.fromUuid;
  try {
    const f = serviceHarness();
    f.flags.set("field", normalizeBattle({ units: [unit("a"), unit("reserve", null)] }));
    const opened = [];
    let allowed = true;
    globalThis.fromUuid = async uuid => ({ ...npc, testUserPermission: (_user, permission) => allowed && permission === "OBSERVER", sheet: { render: value => opened.push({ uuid, value }) } });
    for (const isGM of [true, false]) {
      globalThis.game = { user: { isGM } };
      const app = new LandBattleApplication(f.scenes.get("field"), f.service);
      for (const id of ["a", "reserve"]) {
        app.lastSheetOpen = null;
        const target = { closest: selector => selector.includes(".mk-lb-hex[data-unit-id]") ? { dataset: { unitId: id } } : null };
        const before = opened.length;
        await app.onClick({ target, detail: 1, timeStamp: 100 });
        assert.equal(opened.length, before);
        await app.onClick({ target, detail: 1, timeStamp: 200 });
        await app.onDoubleClick({ target });
        assert.equal(opened.length, before + 1);
        assert.equal(app.selectedId, id);
      }
      allowed = false;
      await app.openUnitSheet("a");
      assert.equal(opened.length, (isGM ? 2 : 4));
      allowed = true;
    }
    assert.ok(opened.every(entry => entry.uuid === npc.uuid && entry.value === true));
    assert.equal(f.writes.length, 0);
  } finally { globalThis.fromUuid = originalFromUuid; }
});

test("terrain painting edits occupied hexes without moving units and blocks drags until Done", async () => {
  globalThis.game = { user: { isGM: true } };
  const f = serviceHarness();
  f.flags.set("field", normalizeBattle({ units: [unit("a")] }));
  const app = new LandBattleApplication(f.scenes.get("field"), f.service);
  const originalUnits = f.service.read(f.scenes.get("field")).units;
  app.terrainBrush = { type: "river", img: "worlds/campaign/river.png", layout: "flat" };
  app.terrainMode = "paint";
  const target = { closest: selector => selector === ".mk-lb-hex" ? { dataset: { column: "0", row: "0" } } : null };
  await app.onClick({ target });
  assert.equal(f.service.read(f.scenes.get("field")).terrain[0].type, "river");
  assert.deepEqual(f.service.read(f.scenes.get("field")).units, originalUnits);
  const context = await app._prepareContext({});
  assert.equal(context.canMove, false);
  assert.equal(context.cells[0].terrain.img, app.terrainBrush.img);
  assert.ok(context.cells.every(cell => cell.interactive));
  let prevented = false;
  app.onDragStart({ target: { closest: () => ({ dataset: { unitId: "a" } }) }, preventDefault() { prevented = true; } });
  assert.equal(prevented, true);
  app.terrainMode = "erase";
  await app.onClick({ target });
  assert.deepEqual(f.service.read(f.scenes.get("field")).terrain, []);
  const control = { dataset: { battleAction: "terrain-done" } };
  await app.onClick({ target: { closest: selector => selector === "[data-battle-action]" ? control : null }, preventDefault() {} });
  assert.equal(app.terrainMode, null);
  assert.equal((await app._prepareContext({})).canMove, true);
});

test("travel animations step through hexes and resume across renders and terrain angle changes for all viewers", () => {
  const f = serviceHarness();
  for (const isGM of [true, false]) {
    globalThis.game = { user: { isGM } };
    const app = new LandBattleApplication(f.scenes.get("field"), f.service);
    const calls = [];
    const miniature = { dataset: { unitId: "a" }, draggable: isGM, animate(frames, options) {
      const animation = { cancel() { this.cancelled = true; } };
      calls.push({ frames, options, animation });
      return animation;
    } };
    app.element = { querySelectorAll: () => [miniature] };
    const initial = normalizeBattle({ units: [unit("a")] });
    app.animateMovements(initial, 1000);
    assert.equal(calls.length, 0);
    const moved = applyBattleCommand(initial, { type: "move", unitId: "a", from: { column: 0, row: 0 }, position: { column: 3, row: 2 } });
    app.animateMovements(moved, 1100);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].frames.length - 1, hexDistance(initial.units[0].position, moved.units[0].position));
    assert.equal(calls[0].options.duration, (calls[0].frames.length - 1) * 220);
    assert.notEqual(calls[0].frames[0].left, calls[0].frames.at(-1).left);
    assert.equal(calls[0].animation.currentTime, 0);
    assert.equal(miniature.draggable, false);
    let prevented = false;
    app.onDragStart({ target: { closest: () => miniature }, preventDefault() { prevented = true; } });
    assert.equal(prevented, true);
    app.animateMovements(moved, 1250);
    assert.equal(calls[0].animation.cancelled, true);
    assert.equal(calls[1].animation.currentTime, 150);
    assert.deepEqual(calls[1].frames, calls[0].frames);
    const tilted = normalizeBattle({ ...moved, terrainAngle: 55 });
    app.animateMovements(tilted, 1300);
    assert.equal(calls[2].animation.currentTime, 200);
    assert.notEqual(calls[2].frames[0].top, calls[1].frames[0].top);
    calls[2].animation.onfinish();
    assert.equal(app.movements.size, 0);
    assert.equal(app.animations.size, 0);
    assert.equal(miniature.draggable, isGM);
    app.animateMovements(tilted, 1500);
    assert.equal(calls.length, 3);
  }
});

test("travel animations clean up removed units and honor reduced-motion preferences", () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "matchMedia");
  let reduced = false;
  Object.defineProperty(globalThis, "matchMedia", { configurable: true, value: () => ({ matches: reduced }) });
  try {
    globalThis.game = { user: { isGM: true } };
    const f = serviceHarness();
    const app = new LandBattleApplication(f.scenes.get("field"), f.service);
    const animations = [];
    app.element = { querySelectorAll: () => [{ dataset: { unitId: "a" }, animate() {
      const animation = { cancel() { this.cancelled = true; } };
      animations.push(animation);
      return animation;
    } }] };
    const initial = normalizeBattle({ units: [unit("a")] });
    const moved = applyBattleCommand(initial, { type: "move", unitId: "a", from: { column: 0, row: 0 }, position: { column: 3, row: 2 } });
    app.animateMovements(initial, 1000);
    reduced = true;
    app.animateMovements(moved, 1100);
    assert.equal(animations.length, 0);
    reduced = false;
    app.animateMovements(initial, 1200);
    assert.equal(animations.length, 1);
    app.animateMovements(normalizeBattle(), 1250);
    assert.equal(animations[0].cancelled, true);
    assert.equal(app.movements.size, 0);
    assert.equal(app.animations.size, 0);
  } finally {
    if (descriptor) Object.defineProperty(globalThis, "matchMedia", descriptor);
    else delete globalThis.matchMedia;
  }
});

test("token scaling keeps geometry, base anchors and drop coordinates unchanged at every angle", async () => {
  globalThis.game = { user: { isGM: true } };
  const f = serviceHarness();
  const app = new LandBattleApplication(f.scenes.get("field"), f.service);
  for (const hexSize of [48, 144, 240]) for (const terrainAngle of [0, 30, 55, 80]) {
    f.flags.set("field", { units: [unit("a", 3, 4)], hexSize, terrainAngle });
    const original = await app._prepareContext({});
    for (const tokenScale of [25, 75, 200]) {
      f.flags.set("field", { units: [unit("a", 3, 4)], hexSize, tokenScale, terrainAngle });
      const scaled = await app._prepareContext({});
      assert.equal(scaled.miniatureScale, hexSize / 96 * tokenScale / 100);
      assert.deepEqual(scaled.layout, original.layout);
      assert.deepEqual(scaled.cells, original.cells);
      assert.deepEqual(scaled.miniatures, original.miniatures);
      const origin = hexPosition(1, 2, hexSize);
      const screen = projectBattlePoint({ x: origin.left + scaled.layout.hexWidth / 2, y: origin.top + scaled.layout.hexRadius }, scaled.layout);
      const stage = { getBoundingClientRect: () => ({ left: 40, top: 70 }) };
      assert.deepEqual(app.cellFromEvent({ clientX: 40 + screen.x, clientY: 70 + screen.y,
        target: { closest: selector => selector === ".mk-lb-map-stage" ? stage : null },
      }), { column: 1, row: 2 });
    }
  }
  assert.equal(f.writes.length, 0);
});

test("unit drags include their Scene and starting hex, and cross-Scene drops are ignored", async () => {
  globalThis.game = { user: { isGM: true } };
  const f = serviceHarness();
  f.flags.set("field", { units: [unit("a")] });
  const app = new LandBattleApplication(f.scenes.get("field"), f.service);
  const payloads = new Map();
  app.onDragStart({
    target: { closest: () => ({ dataset: { unitId: "a" } }) },
    dataTransfer: { setData: (mime, value) => payloads.set(mime, value) },
  });
  const payload = JSON.parse(payloads.get("application/json"));
  assert.deepEqual(payload, { type: "mk-shadowdark.landBattleUnit", sceneId: "field", unitId: "a", from: { column: 0, row: 0 } });
  const drop = data => ({
    target: { closest: selector => selector === ".mk-lb-hex" ? { dataset: { column: "2", row: "2" } } : null },
    dataTransfer: { getData: () => JSON.stringify(data) }, preventDefault() {}, stopPropagation() {},
  });
  await app.onDrop(drop({ ...payload, sceneId: "other" }));
  assert.equal(f.writes.length, 0);
  await app.onDrop(drop(payload));
  assert.deepEqual(f.flags.get("field").units[0].position, { column: 2, row: 2 });
});

test("dragging onto the projected board surface resolves the hex from client coordinates", async () => {
  globalThis.game = { user: { isGM: true } };
  const f = serviceHarness();
  f.flags.set("field", { units: [unit("a")] });
  const app = new LandBattleApplication(f.scenes.get("field"), f.service);
  for (const hexSize of [48, 144, 240]) for (const terrainAngle of [0, 30, 55, 80]) {
    f.flags.set("field", { units: [unit("a")], hexSize, terrainAngle });
    const layout = hexLayout(10, 8, terrainAngle, hexSize), origin = hexPosition(3, 4, hexSize);
    const screen = projectBattlePoint({ x: origin.left + layout.hexWidth / 2, y: origin.top + layout.hexHeight / 2 }, layout);
    const stage = { getBoundingClientRect: () => ({ left: 40, top: -100 }) };
    const event = { clientX: 40 + screen.x, clientY: -100 + screen.y,
      target: { closest: selector => selector === ".mk-lb-map-stage" ? stage : null },
    };
    assert.deepEqual(app.cellFromEvent(event), { column: 3, row: 4 });
    const context = await app._prepareContext({});
    assert.equal(context.layout.unitScale, hexSize / 96);
    assert.equal(context.layout.hexHeight, hexSize);
    assert.equal(f.writes.length, 0);
  }
});

test("module wiring exposes a discoverable board, refreshes Scene changes and cleans up deleted Scenes", async () => {
  const f = serviceHarness(), hooks = new Map(), module = {};
  f.env.Hooks = { on: (key, fn) => hooks.set(key, fn), once: (key, fn) => hooks.set(key, fn) };
  f.env.foundry.applications = globalThis.foundry.applications;
  f.env.game.modules = new Map([[MODULE_ID, module]]);
  f.env.canvas = { scene: f.scenes.get("field") };
  const runtime = registerLandBattle(f.env);
  const controls = { tokens: { tools: {} } };
  hooks.get("getSceneControlButtons")(controls);
  assert.equal(controls.tokens.tools["mk-land-battle"].button, true);
  hooks.get("ready")();
  const app = await module.api.landBattle.open();
  assert.equal(app.scene.id, "field");
  hooks.get("updateScene")(app.scene, { flags: { [MODULE_ID]: { [BATTLE_FLAG]: {} } } });
  assert.equal(app.renders, 2);
  app.close = async () => { app.closed = true; };
  hooks.get("deleteScene")(app.scene);
  assert.equal(app.closed, true);
  assert.equal(runtime.windows.size, 0);
  const manifest = JSON.parse(await readFile(new URL("../module.json", import.meta.url), "utf8"));
  assert.ok(manifest.esmodules.includes("scripts/land-battle/land-battle.js"));
  assert.ok(manifest.styles.includes("styles/land-battle.css"));
});

test("English labels expand into Foundry namespaces without discarding Land Battle or character-sheet translations", async () => {
  const english = JSON.parse(await readFile(new URL("../lang/en.json", import.meta.url), "utf8"));
  const translations = {};
  for (const [key, value] of Object.entries(english)) {
    const parts = key.split(".");
    // Foundry expands dotted keys before loading the file. A text leaf must never
    // also name a namespace, or expansion throws and the entire file is discarded.
    for (let length = 1; length < parts.length; length++) {
      const prefix = parts.slice(0, length).join(".");
      assert.ok(!(prefix in english), `Translation ${prefix} is also a namespace for ${key}`);
    }
    const leaf = parts.pop();
    const parent = parts.reduce((object, part) => object[part] ??= {}, translations);
    parent[leaf] = value;
  }
  const localize = key => key.split(".").reduce((object, part) => object?.[part], translations) ?? key;
  globalThis.game = { user: { isGM: true }, i18n: {
    localize, format: (key, data) => localize(key).replace(/\{([^}]+)\}/g, (_match, name) => data[name]),
  } };
  assert.equal(battleLabel("battleLog"), "Battle log");
  assert.equal(battleLabel("log.added", { unit: "Iron Company" }), "Iron Company mustered.");
  assert.equal(localize("MK_SHADOWDARK.brawl.name"), "Brawl");
  assert.equal(localize("MK_SHADOWDARK.brawl.weaponSubtext"), "Melee \u2022 Close \u2022 STR vs STR / DEX");
  const f = serviceHarness();
  const app = new LandBattleApplication(f.scenes.get("field"), f.service);
  const context = await app._prepareContext({});
  assert.equal(context.labels.battleLog, "Battle log");
  for (const [key, value] of Object.entries(context.labels)) {
    assert.equal(value.startsWith("MK_SHADOWDARK."), false, `Untranslated board label: ${key}`);
  }
});
