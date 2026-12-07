const MODULE_ID = "mk-shadowdark";
const RENOWN_EVENTS = Object.freeze([
  { id: "honored", delta: 1 }, { id: "spending", delta: 1 }, { id: "triumph", delta: 1 },
  { id: "humiliation", delta: -1 }, { id: "law", delta: -1 }, { id: "fashion", delta: -1 },
  { id: "fauxPas", delta: -1 }, { id: "offense", delta: -1 }
]);
const RENOWN_TIERS = Object.freeze([
  { key: "invisible", max: 3, bonus: 0, range: "3 or less" },
  { key: "favored", max: 7, bonus: 1, range: "4–7" },
  { key: "known", max: 11, bonus: 2, range: "8–11" },
  { key: "celebrity", max: Infinity, bonus: 3, range: "12+" }
]);

function renownRulesEnabled() {
  try { return globalThis.game?.system?.id === "shadowdark" && game.settings.get(MODULE_ID, "renownRulesEnabled") === true; }
  catch { return false; }
}

function isRenownCharacter(actor) {
  return actor?.type === "Player" && !(actor.getFlag?.(MODULE_ID, "isGroup") ?? actor.flags?.[MODULE_ID]?.isGroup);
}

function getRenown(actor) {
  const value = Number(actor?.system?.renown);
  return Number.isSafeInteger(value) ? value : 0;
}

function getRenownTier(score) {
  return RENOWN_TIERS.find(tier => Number(score) <= tier.max) ?? RENOWN_TIERS[0];
}

function getRenownBonus(actor) {
  return renownRulesEnabled() && isRenownCharacter(actor) ? getRenownTier(getRenown(actor)).bonus : 0;
}

function getStartingRenown(actor) {
  const ability = actor?.system?.abilities?.cha;
  const modifier = Number(ability?.mod);
  if (Number.isSafeInteger(modifier)) return modifier;
  const value = Number(ability?.value);
  return Number.isSafeInteger(value) ? Math.floor((value - 10) / 2) : 0;
}

function pendingValue(change, path) {
  if (Object.hasOwn(change ?? {}, path)) return { present: true, value: change[path] };
  let current = change;
  for (const key of path.split(".")) {
    if (!current || !Object.hasOwn(current, key)) return { present: false };
    current = current[key];
  }
  return { present: true, value: current };
}

function levelRenownUpdate(actor, change) {
  const update = pendingValue(change, "system.level.value");
  const before = Number(actor?.system?.level?.value);
  const after = Number(update.value);
  if (!update.present || !Number.isSafeInteger(before) || !Number.isSafeInteger(after) || after <= before) return null;
  const explicit = pendingValue(change, "system.renown");
  const base = explicit.present ? Number(explicit.value) : getRenown(actor);
  const value = base + after - before;
  return Number.isSafeInteger(base) && Number.isSafeInteger(value) ? value : null;
}

function hasDoubleOnes(roll) {
  const results = Array.from(roll?.dice ?? []).filter(die => Number(die.faces) === 6)
    .flatMap(die => Array.from(die.results ?? []).filter(result => result.active !== false && !result.discarded));
  return results.length === 2 && results.every(result => Number(result.result) === 1);
}

export {
  MODULE_ID, RENOWN_EVENTS, RENOWN_TIERS, renownRulesEnabled, isRenownCharacter,
  getRenown, getRenownTier, getRenownBonus, getStartingRenown, pendingValue, levelRenownUpdate, hasDoubleOnes
};
