import test from "node:test";
import assert from "node:assert/strict";
import { activateStoredInventoryContextMenu, buildStoredInventoryData } from "../scripts/libs/stored-inventory-ui.js";
import { calculateItemSlots } from "../scripts/libs/inventory-slots.js";
import { getGroupItemSelection } from "../scripts/libs/group-inventory-items.js";

function item(id, quantity = 1) {
  return { id, name: id, type: "Basic", system: {
    quantity, isPhysical: true, slots: { per_slot: 20, slots_used: 1, free_carry: 1 },
  } };
}

test("shared storage cards retain complete quantities, including very large stacks", () => {
  const items = [item("arrows", 1_000_001), item("supplies", 3)];
  const original = structuredClone(items);
  const inventory = buildStoredInventoryData(items, 100);
  assert.deepEqual(inventory.items.map(entry => [entry.id, entry.quantity]), [["arrows", 1_000_001], ["supplies", 3]]);
  assert.equal(inventory.pagination.total, 2);
  assert.deepEqual(items, original);
});

test("shared pagination counts stored documents and keeps off-page capacity in the total", () => {
  const items = Array.from({ length: 121 }, (_, index) => item(String(index), 45));
  const first = buildStoredInventoryData(items, 200);
  const last = buildStoredInventoryData(items, 200, { page: 2 });
  assert.equal(first.items.length, 60);
  assert.equal(first.pagination.total, 121);
  assert.deepEqual(last.items.map(entry => entry.id), ["120"]);
  assert.equal(last.pagination.first, 121);
  assert.equal(last.pagination.hasNext, false);
  assert.equal(first.used, last.used);
  assert.equal(last.used, 242);
  assert.equal(last.overCapacity, true);
  assert.equal(buildStoredInventoryData(items.slice(0, 1), 200, { page: 2 }).pagination.page, 0);
  assert.equal(buildStoredInventoryData([], 200, { page: 2 }).pagination.first, 0);
});

test("the shared card basis retains carried-gear and vault capacity rules", () => {
  const gear = item("gear", 3);
  gear.system.stashed = true;
  assert.equal(buildStoredInventoryData([gear], 100).items[0].slots, 1);
  const carried = buildStoredInventoryData([gear], 100, { slotCalculator: calculateItemSlots });
  assert.equal(carried.items[0].slots, 0);
  assert.equal(carried.used, 0);
});

test("explicit whole-stack selections retain stale and malformed quantity protection", () => {
  const gear = item("arrows", 45);
  const options = { allowWholeStack: true, requireQuantity: true };
  assert.deepEqual(getGroupItemSelection(gear, { quantity: 45, sourceQuantity: 45 }, options), {
    quantity: 45, sourceQuantity: 45, remaining: 0,
  });
  for (const selection of [{}, { quantity: 45 }, { quantity: 45, sourceQuantity: 44 },
    { quantity: 46, sourceQuantity: 45 }, { quantity: 21, sourceQuantity: 45 }]) {
    assert.equal(getGroupItemSelection(gear, selection, options), null);
  }
});

test("shared menu callbacks handle failed edits and deletes and recheck management access", async t => {
  const originals = { foundry: globalThis.foundry, game: globalThis.game, ui: globalThis.ui };
  t.after(() => Object.assign(globalThis, originals));
  t.mock.method(console, "error", () => {});
  const errors = [];
  let entries, allowed = true, attempts = 0;
  globalThis.game = { i18n: { localize: key => key } };
  globalThis.ui = { notifications: { error: message => errors.push(message) } };
  globalThis.foundry = { applications: { ux: { ContextMenu: class {
    constructor(_root, _selector, menuEntries) { entries = menuEntries; }
  } } } };
  const item = { id: "stored", sheet: { render() { throw new Error("editor failed"); } } };
  const sheet = { actor: { items: new Map([[item.id, item]]) } };
  const row = { dataset: { itemId: item.id } };
  activateStoredInventoryContextMenu(sheet, { nodeType: 1 }, {
    theme: "group", selector: "[data-item-id]", itemIdKey: "itemId", canManage: () => allowed,
    onDelete: () => { attempts++; throw new Error("deletion failed"); },
  });
  assert.equal(await entries[0].callback(row), false);
  assert.equal(await entries[1].callback(row), false);
  assert.equal(errors.length, 2);
  assert.equal(attempts, 1);
  allowed = false;
  assert.equal(entries[0].condition(row), false);
  assert.equal(await entries[1].callback(row), false);
  assert.equal(attempts, 1);
  allowed = true;
  sheet.actor.items.delete(item.id);
  assert.equal(entries[1].condition(row), false);
  assert.equal(await entries[0].callback(row), false);
  assert.equal(errors.length, 2);
});
