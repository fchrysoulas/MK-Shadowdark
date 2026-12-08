export const MODULE_ID = "mk-shadowdark";
export const BOAT_ACTOR_TYPE = `${MODULE_ID}.boat`;
export const BOAT_SHEET_ID = `${MODULE_ID}.BoatSheet`;
export const BOAT_ITEM_SECTIONS = Object.freeze([
  { key: "attacks", type: "NPC Attack", newName: "newAttack", empty: "noAttacks" },
  { key: "specialAttacks", type: "NPC Special Attack", newName: "newSpecialAttack", empty: "noSpecialAttacks" },
  { key: "features", type: "NPC Feature", newName: "newFeature", empty: "noFeatures" },
  { key: "properties", type: "Property", newName: "newProperty", empty: "noProperties" },
]);

export function isBoatAbility(item) {
  return BOAT_ITEM_SECTIONS.some(section => section.type === item?.type);
}

export function boatLabel(key, data) {
  const id = `MK_SHADOWDARK.boat.${key}`;
  const i18n = globalThis.game?.i18n;
  return (data ? i18n?.format?.(id, data) : i18n?.localize?.(id)) ?? id;
}
