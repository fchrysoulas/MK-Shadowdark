import test from "node:test";
import assert from "node:assert/strict";
import { core, sheet, tools, documentWithFlags, world } from "./foundry.mjs";
import * as dashboard from "../../../MK-SD-Character-Sheet/scripts/libs/integration.js";
import * as screen from "../../../MK-SD-GM-Tools/scripts/libs/integration.js";
import { migrateLegacyDashboard } from "../../../MK-SD-Character-Sheet/scripts/migration.js";
import { migrateLegacyGmTools } from "../../../MK-SD-GM-Tools/scripts/migration.js";

for (const order of [[core], [sheet], [tools], [core, sheet], [core, tools], [sheet, tools],
  [core, sheet, tools], [tools, sheet, core]]) {
  test("startup and public operations: " + order.join(" → "), async () => {
    const f = await world(order);
    const pc = { ...documentWithFlags(), id: "pc", uuid: "Actor.pc", type: "Player" };
    const group = documentWithFlags({ [core]: { isGroup: true, group: { members: [pc.uuid] } } });
    game.actors.push(pc);
    if (order.includes(sheet)) {
      await assert.rejects(dashboard.transferVaultItemToActor(pc, {}), /contract 1/);
    }
    await f.start();
    const api = f.modules.get(core)?.api;
    for (const id of order) assert.equal(f.modules.get(id).api.version, "test");
    if (api) {
      assert.equal(api.initialization.gmToolsIntegration, "ready");
      assert.equal(api.initialization.characterSheetIntegration, "ready");
      assert.equal(api.gmScreen, f.modules.get(tools)?.api.gmScreen);
      assert.equal(api.characterDashboard, f.modules.get(sheet)?.api.characterDashboard);
    }
    if (order.includes(tools)) {
      const supported = f.modules.get(tools).api.supportedCoreContractVersion;
      assert.equal(supported, 1);
      if (api) assert.equal(api.gmToolsIntegration.contractVersion, supported);
      assert.equal(typeof f.modules.get(tools).api.gmScreen.open, "function");
      assert.deepEqual(screen.getStandaloneParty().members, [pc]);
      assert.deepEqual(screen.getGroupAssignments(group).exploration?.order, api ? [pc.uuid] : undefined);
    }
    if (order.includes(sheet)) {
      const supported = f.modules.get(sheet).api.supportedCoreContractVersion;
      assert.equal(supported, 1);
      if (api) assert.equal(api.characterSheetIntegration.contractVersion, supported);
      assert.equal(typeof f.modules.get(sheet).api.characterDashboard.assignQuickSlot, "function");
      assert.equal(dashboard.getItemHandUse({ type: "weapon", system: { equipped: true } }).hands, 1);
      if (api) assert.equal(await dashboard.transferVaultItemToActor(pc, {}), null);
      else await assert.rejects(dashboard.transferVaultItemToActor(pc, {}), /contract 1/);
    }
    assert.deepEqual(f.notifications, []);
  });
}

test("disabled companions with stale APIs are ignored", async () => {
  const f = await world([core], { disabled: [sheet, tools] });
  for (const id of [sheet, tools]) f.modules.get(id).api = { characterDashboard: {}, gmScreen: {} };
  await f.start();
  const api = f.modules.get(core).api;
  assert.equal(api.gmScreen, undefined);
  assert.equal(api.characterDashboard, undefined);
  f.modules.get(core).active = false;
  await assert.rejects(dashboard.transferGroupInventoryItemToActor({}, {}), /contract 1/);
  assert.equal(await screen.stageEncounterMessage({}), null);
  assert.match(f.notifications.at(-1), /contract 1/);
});

test("Scene context keeps its owner across companion writes, disable, edits and re-enable", async () => {
  const f = await world([core, tools]);
  const scene = documentWithFlags();
  await f.start();
  const gmTools = f.modules.get(tools);
  const base = f.modules.get(core).api.environment;
  const companion = gmTools.api.environment;
  gmTools.active = false;
  const initial = await base.setSceneContext({ terrain: "Hills" }, scene);
  assert.deepEqual(scene.flags[core].encounterContext, initial);
  gmTools.active = true;
  const saved = await companion.setSceneContext({ terrain: "Sea", period: "day" }, scene);
  assert.deepEqual(base.getSceneContext(scene), saved);
  gmTools.active = false;
  const edit = await base.setSceneContext({ terrain: "Forest", period: "night" }, scene);
  assert.deepEqual(base.getSceneContext(scene), edit);
  assert.deepEqual(scene.flags[core].encounterContext, initial);
  gmTools.active = true;
  assert.deepEqual(companion.getSceneContext(scene), edit);
  assert.deepEqual(scene.flags[tools].encounterContext, edit);
  game.user = f.player;
  assert.equal(await companion.setSceneContext(initial, scene), null);
  assert.equal(await base.setSceneContext(initial, scene), null);
  assert.equal(scene.writes.length, 3);
});

test("both extractions resume interrupted migrations without overwriting existing values", async () => {
  const f = await world([core, sheet, tools]);
  const pc = { ...documentWithFlags({ core: { sheetClass: core + ".MKCharacterDashboardSheet" },
    [core]: { quickSlots: ["old"] }, [sheet]: { quickSlots: ["mine"] } }), type: "Player" };
  const item = documentWithFlags({ [core]: { bodySlot: "leftHand" } });
  pc.items = [item];
  const scene = documentWithFlags({ [core]: { encounterContext: { terrain: "Forest" } } });
  const table = documentWithFlags({ [core]: { sourceTable: { key: "loot" } } });
  game.actors.push(pc);
  game.tables.push(table);
  game.scenes.push(scene);
  f.stored.set(core + ".characterDashboardTheme", "legacy");
  f.stored.set(core + ".characterDashboardEnabled", false);
  f.stored.set(sheet + ".characterDashboardTheme", "custom");
  f.stored.set(core + ".gmScreenEnabled", false);
  for (const user of [f.player, f.otherGm]) {
    game.user = user;
    assert.equal(await migrateLegacyDashboard(), false);
    assert.equal(await migrateLegacyGmTools(), false);
  }
  assert.equal(scene.writes.length, 0);
  assert.equal(item.writes.length, 0);
  game.user = f.gm;
  for (const [doc, migrate, scope] of [[item, migrateLegacyDashboard, sheet], [table, migrateLegacyGmTools, tools]]) {
    const update = doc.update;
    doc.update = async () => { throw Error("interrupted write"); };
    await assert.rejects(migrate(), /interrupted write/);
    assert.equal(f.stored.has(scope + ".migrationVersion"), false);
    doc.update = update;
    assert.equal(await migrate(), true);
    assert.equal(await migrate(), false);
    assert.equal(doc.writes.length, 1);
  }
  assert.equal(f.stored.get(sheet + ".characterDashboardTheme"), "custom");
  assert.equal(f.stored.get(sheet + ".characterDashboardEnabled"), false);
  assert.equal(pc.flags.core.sheetClass, sheet + ".MKCharacterDashboardSheet");
  assert.equal(pc.writes.length, 1);
  assert.equal(f.stored.get(tools + ".gmScreenEnabled"), false);
  assert.deepEqual(dashboard.readSheetFlag(pc, "quickSlots"), ["mine"]);
  assert.equal(dashboard.readSheetFlag(item, "bodySlot"), "leftHand");
  assert.equal(item.flags[core].bodySlot, "leftHand");
  assert.deepEqual(screen.readToolFlag(table, "sourceTable"), { key: "loot" });
  assert.equal(scene.writes.length, 1);
  assert.deepEqual(scene.flags[tools].encounterContext, scene.flags[core].encounterContext);
});
