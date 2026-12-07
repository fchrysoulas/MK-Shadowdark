import test from "node:test";
import assert from "node:assert/strict";
import { buildInventoryCardPage, buildInventoryItemCards, getGroupItemSelection } from "../scripts/libs/group-inventory-items.js";

function item(id, quantity, perSlot = 1, freeCarry = 0) {
  return { id, system: { quantity, isPhysical: true, slots: { per_slot: perSlot, slots_used: 1, free_carry: freeCarry } } };
}

test("huge stored quantities allocate only one page of cards and the final card remains reachable", () => {
  const gear = item("gear", 1_000_001);
  const first = buildInventoryCardPage([gear]);
  assert.equal(first.items.length, 60);
  assert.equal(first.total, 1_000_001);
  assert.equal(first.pageCount, 16_667);
  const last = buildInventoryCardPage([gear], { page: first.pageCount - 1 });
  assert.equal(last.items.length, 41);
  assert.equal(last.last, 1_000_001);
  assert.equal(last.hasNext, false);
  assert.equal(gear.system.quantity, 1_000_001);
  assert.deepEqual(getGroupItemSelection(gear, last.items.at(-1)), { quantity: 1, sourceQuantity: 1_000_001, remaining: 1_000_000 });
});

test("page boundaries preserve item order, ammunition partial cards and free carry slot totals", () => {
  const gear = [item("a", 3, 1, 1), item("b", 45, 20, 1), item("c", 2)];
  const expected = gear.flatMap(value => buildInventoryItemCards(value));
  const pages = Array.from({ length: 4 }, (_, page) => buildInventoryCardPage(gear, { page, pageSize: 2 }).items).flat();
  assert.deepEqual(pages, expected);
  assert.equal(pages.findLast(card => card.id === "b").quantity, 5);
  assert.equal(pages.reduce((sum, card) => sum + card.slots, 0), expected.reduce((sum, card) => sum + card.slots, 0));
  gear[1].system.quantity = 44;
  assert.equal(getGroupItemSelection(gear[1], pages.find(card => card.id === "b")), null);
});

test("pagination clamps pages after removals and handles empty inventories and malformed page sizes", () => {
  assert.deepEqual(buildInventoryCardPage([], { page: 20 }).items, []);
  assert.equal(buildInventoryCardPage([item("a", 1)], { page: 20 }).page, 0);
  for (const pageSize of [0, -1, Infinity, NaN, 1.5]) {
    assert.equal(buildInventoryCardPage([item("a", 10_000)], { page: -1, pageSize }).items.length, 60);
  }
});
