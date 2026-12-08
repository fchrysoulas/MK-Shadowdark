import assert from "node:assert/strict";
import test from "node:test";
import { getNpcAttackDisplayData, getNpcAttackMainText, getNpcAttackPropertiesText } from "../scripts/libs/npc-attack-display.js";

function attack(system = {}) {
  return { name: "Spear", system: { attack: { num: 1 }, damage: { value: "3d6" }, bonuses: { attackBonus: 2 }, ...system } };
}

function locale() {
  globalThis.CONFIG = { SHADOWDARK: { RANGES: { close: "range.close", near: "range.near" }, WEAPON_TYPES: { melee: "type.melee", ranged: "type.ranged" } } };
  const labels = { "range.close": "Close", "range.near": "Near", "type.melee": "Melee", "type.ranged": "Ranged" };
  globalThis.game = { i18n: { localize: key => labels[key] ?? key } };
}

test("NPC and Boat summaries use the reference count, name, bonus and damage format", async () => {
  locale();
  assert.equal(getNpcAttackMainText(attack()), "1 Spear +2 (3d6)");
  assert.deepEqual(getNpcAttackDisplayData(attack()), { count: 1, name: "Spear", bonus: "+2", damage: "3d6" });
  assert.equal(await getNpcAttackPropertiesText(attack()), "Ranged • 3d6");
});

test("details localize attack type and ranges and resolve Weapon properties without exposing missing UUIDs", async () => {
  locale();
  globalThis.fromUuid = async uuid => {
    if (uuid === "Item.magical") return { name: "Magical" };
    throw new Error("Unavailable");
  };
  const item = attack({ ranges: ["close", "near"], properties: ["Item.missing", "Item.magical", { name: "Versatile" }] });
  assert.equal(await getNpcAttackPropertiesText(item), "Melee • Close/Near • 3d6 • Magical, Versatile");
  item.getPropertyItems = async () => [null, { name: "Magical" }];
  assert.equal(await getNpcAttackPropertiesText(item), "Melee • Close/Near • 3d6 • Magical");
  item.getPropertyItems = async () => { throw new Error("Missing Property"); };
  assert.equal(await getNpcAttackPropertiesText(item), "Melee • Close/Near • 3d6 • Magical, Versatile");
});

test("summaries preserve multiple attacks, signed penalties, damage bonuses and special damage", () => {
  const item = attack({ attack: { num: 2 }, bonuses: { attackBonus: -2, damageBonus: -1 }, damage: { value: "1d8", special: "fire" } });
  assert.equal(getNpcAttackMainText(item), "2 Spear -2 (1d8-1 + fire)");
  item.system.bonuses = { attackBonus: 0, damageBonus: 3 };
  assert.equal(getNpcAttackMainText(item), "2 Spear (1d8+3 + fire)");
});

test("sheets can format before optional globals are ready and retain native text when damage is absent", async () => {
  delete globalThis.CONFIG;
  delete globalThis.game;
  delete globalThis.fromUuid;
  const item = attack({ damage: {}, properties: ["Item.missing"], ranges: ["close"] });
  assert.equal(getNpcAttackMainText(item, "native attack"), "native attack");
  assert.equal(await getNpcAttackPropertiesText(item), "Melee • close");
  assert.equal(getNpcAttackDisplayData(item).damage, "");
});
