import { buildInventoryData, getInventoryItemSlots } from "./inventory-slots.js";
import { getGroupItemSelection } from "./group-inventory-items.js";
import { discardStoredInventoryItem } from "./stored-inventory-service.js";
import { confirmGmDialog } from "./dialog-v2.js";
import { getSheetTheme } from "./sheet-themes.js";

const ITEM_TEMPLATE = "modules/mk-shadowdark/templates/partials/stored-inventory-item.hbs";

export async function prepareStoredInventoryTemplate() {
  await globalThis.foundry?.applications?.handlebars?.loadTemplates?.([ITEM_TEMPLATE]);
}

export function buildStoredInventoryData(items, capacity, { page = 0, pageSize = 60, slotCalculator = getInventoryItemSlots } = {}) {
  const inventory = buildInventoryData(items, capacity, slotCalculator);
  const total = inventory.items.length;
  const size = Number.isSafeInteger(pageSize) && pageSize > 0 ? Math.min(pageSize, 200) : 60;
  const pageCount = Math.max(1, Math.ceil(total / size));
  const current = Math.max(0, Math.min(Number.isSafeInteger(page) ? page : 0, pageCount - 1));
  const visible = inventory.items.slice(current * size, (current + 1) * size);
  return {
    ...inventory, items: visible,
    pagination: {
      page: current, pageCount, total, first: total ? current * size + 1 : 0, last: current * size + visible.length,
      hasPages: pageCount > 1, hasPrevious: current > 0, hasNext: current + 1 < pageCount,
      previous: current - 1, next: current + 1,
    },
  };
}

function label(key, data) {
  const i18n = globalThis.game?.i18n;
  const path = `MK_SHADOWDARK.storedInventory.${key}`;
  return data ? i18n?.format?.(path, data) ?? path : i18n?.localize?.(path) ?? path;
}

export function activateStoredInventoryContextMenu(sheet, html, { theme, selector, itemIdKey, canManage, onDelete }) {
  if (sheet._storedInventoryContextMenu?.element?.isConnected) void sheet._storedInventoryContextMenu.close({ animate: false });
  const ContextMenu = globalThis.foundry?.applications?.ux?.ContextMenu;
  const root = html?.nodeType === 1 ? html : html?.[0];
  if (!ContextMenu || !root || !canManage()) return;
  const currentItem = row => canManage() && sheet.actor.items?.get?.(row?.dataset?.[itemIdKey]);
  const reportError = error => {
    console.error("mk-shadowdark | Could not update stored inventory", error);
    globalThis.ui?.notifications?.error?.(label("failed"));
  };
  const perform = async (row, action) => {
    const item = currentItem(row);
    if (!item) return false;
    try { return await action(item); }
    catch (error) { reportError(error); return false; }
  };
  class InventoryContextMenu extends ContextMenu {
    _setPosition(menu, target, options) {
      menu.classList.remove("mk-sheet-theme-dark", "mk-sheet-theme-light");
      menu.classList.add("mk-stored-inventory-context-menu", ...getSheetTheme(theme).classes);
      return super._setPosition(menu, target, options);
    }
  }
  sheet._storedInventoryContextMenu = new InventoryContextMenu(root, selector, [{
    name: "MK_SHADOWDARK.storedInventory.edit", icon: '<i class="fas fa-pen" aria-hidden="true"></i>',
    condition: row => Boolean(currentItem(row)),
    callback: row => perform(row, item => item.sheet?.render(true)),
  }, {
    name: "MK_SHADOWDARK.storedInventory.delete", icon: '<i class="fas fa-trash" aria-hidden="true"></i>',
    condition: row => Boolean(currentItem(row)),
    callback: row => perform(row, () => onDelete(row)),
  }], { jQuery: false, fixed: true });
}

export async function deleteStoredInventoryItem(sheet, row, { theme, itemIdKey, canManage }) {
  if (!canManage()) return false;
  const { itemQuantity: quantity, sourceQuantity } = row?.dataset ?? {};
  const itemId = row?.dataset?.[itemIdKey];
  const item = sheet.actor.items?.get?.(itemId);
  const selection = item && getGroupItemSelection(item, { quantity, sourceQuantity }, { allowWholeStack: true, requireQuantity: true });
  if (!selection) {
    globalThis.ui?.notifications?.warn?.(label("changed"));
    return false;
  }
  const name = document.createElement("span");
  name.textContent = item.name;
  const confirmed = await confirmGmDialog({
    title: label("deleteTitle"), content: label("deletePrompt", { name: name.innerHTML, quantity: selection.quantity }),
    yes: { label: label("delete") }, no: { label: label("cancel"), default: true },
    classes: ["mk-stored-inventory-dialog", ...getSheetTheme(theme).classes],
  });
  if (!confirmed) return false;
  const current = sheet.actor.items?.get?.(itemId);
  const selected = current === item && getGroupItemSelection(current, { quantity, sourceQuantity }, { allowWholeStack: true, requireQuantity: true });
  if (!canManage() || !selected) {
    globalThis.ui?.notifications?.warn?.(label("changed"));
    return false;
  }
  return Boolean(await discardStoredInventoryItem(current, selected, { wholeStack: selected.remaining === 0 }));
}
