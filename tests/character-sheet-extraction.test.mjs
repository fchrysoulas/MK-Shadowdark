import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  installCharacterSheetIntegration, getCharacterSheetHandSide, setCharacterSheetHandSide
} from "../scripts/libs/character-sheet-integration.js";
import { getItemHandUse } from "../scripts/libs/equipment.js";
import { transferVaultItemToActor } from "../scripts/libs/bastion-vault-transfer.js";
import { transferGroupInventoryItemToActor } from "../scripts/libs/group-inventory-transfer.js";

test("MK-Shadowdark no longer loads or configures the extracted sheets", async () => {
  const manifest = JSON.parse(await readFile("module.json", "utf8"));
  assert.ok(manifest.esmodules.every(path => !/character-dashboard|item-dashboard/.test(path)));
  assert.ok(manifest.styles.every(path => !/character-dashboard|item-dashboard/.test(path)));
  const settings = await readFile("scripts/libs/settings.js", "utf8");
  assert.doesNotMatch(settings, /characterDashboardEnabled|characterDashboardTheme/);
});

test("the public integration uses the existing equipment and authoritative transfer services", () => {
  const api = {};
  installCharacterSheetIntegration(api);
  assert.equal(api.characterSheetIntegration.contractVersion, 1);
  assert.deepEqual(api.characterSheetIntegration.capabilities, ["equipment", "sharedInventory", "vaultTransfer", "wounds"]);
  assert.equal(api.characterSheetIntegration.wounds, undefined);
  api.wounds = { open() {} };
  assert.equal(api.characterSheetIntegration.wounds, api.wounds);
  assert.equal(api.characterSheetIntegration.equipment.getItemHandUse, getItemHandUse);
  assert.equal(api.characterSheetIntegration.inventory.transferVaultItemToActor, transferVaultItemToActor);
  assert.equal(api.characterSheetIntegration.inventory.transferGroupInventoryItemToActor, transferGroupInventoryItemToActor);
});

test("existing dashboard macros follow the new module only while it is active", () => {
  const module = { active: true, api: { characterDashboard: { open() {} } } };
  globalThis.game = { modules: new Map([["mk-sd-character-sheet", module]]) };
  const api = {};
  installCharacterSheetIntegration(api);
  assert.equal(api.characterDashboard, module.api.characterDashboard);
  module.active = false;
  assert.equal(api.characterDashboard, undefined);
  module.active = true;
  module.api.characterDashboard = { slots: [] };
  assert.equal(api.characterDashboard, module.api.characterDashboard);
});

test("token equipment respects migrated hand sides and updates the active sheet namespace", async () => {
  const module = { active: true };
  globalThis.game = { modules: new Map([["mk-sd-character-sheet", module]]) };
  const item = {
    flags: { "mk-shadowdark": { handSide: "right" }, "mk-sd-character-sheet": { handSide: "left" } },
    async update(changes) { this.changes = changes; }
  };
  assert.equal(getCharacterSheetHandSide(item), "left");
  await setCharacterSheetHandSide(item, "right");
  assert.deepEqual(item.changes, {
    "flags.mk-sd-character-sheet.handSide": "right", "flags.mk-shadowdark.-=handSide": null
  });
  module.active = false;
  await setCharacterSheetHandSide(item, "left");
  assert.deepEqual(item.changes, {
    "flags.mk-shadowdark.handSide": "left", "flags.mk-sd-character-sheet.-=handSide": null
  });
  delete item.flags["mk-sd-character-sheet"];
  assert.equal(getCharacterSheetHandSide(item), "right");
});
