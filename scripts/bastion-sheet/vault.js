import { BASTION_VAULT_CAPACITY } from "./constants.js";
import { buildStoredInventoryData } from "../libs/stored-inventory-ui.js";

function buildVaultData(items, capacity = BASTION_VAULT_CAPACITY, options = {}) {
  const number = Number(capacity);
  return buildStoredInventoryData(items, Math.max(1, Number.isFinite(number) ? number : BASTION_VAULT_CAPACITY), options);
}

export { buildVaultData };
export {
  getInventoryItemSlots as getVaultItemSlots,
  getInventoryItemView as getVaultItemView,
} from "../libs/inventory-slots.js";
