import { calculateItemSlots } from "./inventory-slots.js";

function getGroupItemQuantity(item) {
  const value = Number(item?.system?.quantity ?? 1);
  return Number.isFinite(value) ? Math.max(1, Math.floor(value)) : 1;
}

function getGroupItemStackLimit(item) {
  const value = Number(item?.system?.slots?.per_slot ?? 1);
  return Number.isFinite(value) ? Math.max(1, Math.floor(value)) : 1;
}

function getGroupItemSelection(item, selection = {}, { allowWholeStack = false, requireQuantity = false } = {}) {
  const sourceQuantity = getGroupItemQuantity(item);
  if (allowWholeStack && !requireQuantity && selection.quantity === undefined && selection.sourceQuantity === undefined) {
    return { quantity: sourceQuantity, sourceQuantity, remaining: 0 };
  }
  const quantity = Number(selection.quantity);
  const expected = Number(selection.sourceQuantity);
  if (!Number.isSafeInteger(quantity) || quantity < 1 || (quantity > getGroupItemStackLimit(item)
    && !(allowWholeStack && quantity === sourceQuantity))
    || !Number.isSafeInteger(expected) || expected !== sourceQuantity || quantity > sourceQuantity) return null;
  return { quantity, sourceQuantity, remaining: sourceQuantity - quantity };
}

function buildInventoryItemData(item) {
  const system = item.system ?? {};
  return {
    id: item.id, uuid: item.uuid, name: item.name, img: item.img || "icons/svg/item-bag.svg", type: item.type,
    quantity: Number(system.quantity ?? 1) || 1,
    treasure: !!system.treasure, stashed: !!system.stashed, lost: !!system.lost,
    slots: calculateItemSlots(item),
  };
}

function buildInventoryItemCards(item, { start = 0, limit = Infinity } = {}) {
  const base = buildInventoryItemData(item);
  const sourceQuantity = getGroupItemQuantity(item);
  const stackLimit = getGroupItemStackLimit(item);
  const cards = [];
  let previousSlots = start > 0 ? calculateItemSlots(item, start * stackLimit) : 0;
  for (let offset = start * stackLimit; offset < sourceQuantity && cards.length < limit; offset += stackLimit) {
    const quantity = Math.min(stackLimit, sourceQuantity - offset);
    // Preserve inherited data-model getters and allocate free carry only once across the cards.
    const cumulativeSlots = calculateItemSlots(item, offset + quantity);
    cards.push({ ...base, quantity, sourceQuantity, stackLimit, stackable: stackLimit > 1, slots: cumulativeSlots - previousSlots });
    previousSlots = cumulativeSlots;
  }
  return cards;
}

function buildInventoryCardPage(items, { page = 0, pageSize = 60 } = {}) {
  const entries = Array.from(items);
  const counts = entries.map(item => Math.ceil(getGroupItemQuantity(item) / getGroupItemStackLimit(item)));
  const total = counts.reduce((sum, count) => sum + count, 0);
  const size = Number.isSafeInteger(pageSize) && pageSize > 0 ? Math.min(pageSize, 200) : 60;
  const pageCount = Math.max(1, Math.ceil(total / size));
  const current = Math.max(0, Math.min(Number.isSafeInteger(page) ? page : 0, pageCount - 1));
  const cards = [];
  let skip = current * size;
  for (let index = 0; index < entries.length && cards.length < size; index++) {
    if (skip >= counts[index]) { skip -= counts[index]; continue; }
    cards.push(...buildInventoryItemCards(entries[index], { start: skip, limit: size - cards.length }));
    skip = 0;
  }
  return { items: cards, page: current, pageCount, total,
    first: total ? current * size + 1 : 0, last: current * size + cards.length,
    hasPages: pageCount > 1, hasPrevious: current > 0, hasNext: current + 1 < pageCount,
    previous: current - 1, next: current + 1 };
}

export { buildInventoryItemData, buildInventoryItemCards, buildInventoryCardPage, getGroupItemQuantity, getGroupItemStackLimit, getGroupItemSelection };
