import {
  collectPropertyNames, getItemHandUse, isArmor, isEquipped, isShield, isStashed, isWeapon
} from "./equipment.js";
import { transferVaultItemToActor } from "./bastion-vault-transfer.js";
import { transferGroupInventoryItemToActor } from "./group-inventory-transfer.js";

export function installCharacterSheetIntegration(api) {
  api.characterSheetIntegration = {
    contractVersion: 1,
    capabilities: Object.freeze(["equipment", "sharedInventory", "vaultTransfer", "wounds"]),
    get wounds() { return api.wounds; },
    equipment: { collectPropertyNames, getItemHandUse, isArmor, isEquipped, isShield, isStashed, isWeapon },
    inventory: { transferVaultItemToActor, transferGroupInventoryItemToActor }
  };
  // Existing macros can follow the extracted sheet without keeping a second runtime here.
  Object.defineProperty(api, "characterDashboard", {
    configurable: true, enumerable: true,
    get: () => {
      const module = globalThis.game?.modules?.get?.("mk-sd-character-sheet");
      return module?.active ? module.api?.characterDashboard : undefined;
    }
  });
}

const SHEET_MODULE_ID = "mk-sd-character-sheet";
const MODULE_ID = "mk-shadowdark";

export function getCharacterSheetHandSide(item) {
  return item?.flags?.[SHEET_MODULE_ID]?.handSide
    ?? item?.flags?.[MODULE_ID]?.handSide
    ?? item?.getFlag?.(MODULE_ID, "handSide");
}

export function setCharacterSheetHandSide(item, side) {
  const scope = globalThis.game?.modules?.get?.(SHEET_MODULE_ID)?.active ? SHEET_MODULE_ID : MODULE_ID;
  const other = scope === MODULE_ID ? SHEET_MODULE_ID : MODULE_ID;
  return item.update({
    ["flags." + scope + ".handSide"]: side,
    ["flags." + other + ".-=handSide"]: null
  });
}
