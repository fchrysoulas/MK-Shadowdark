function signedBonus(value) {
  const number = Number(value) || 0;
  return number ? `${number > 0 ? "+" : ""}${number}` : "";
}

function getNpcAttackDisplayData(item) {
  const base = String(item.system?.damage?.value ?? "").trim();
  const special = String(item.system?.damage?.special ?? "").trim();
  return {
    count: Number(item.system?.attack?.num) || 1,
    name: String(item.name ?? "").trim(),
    bonus: signedBonus(item.system?.bonuses?.attackBonus),
    damage: base ? `${base}${signedBonus(item.system?.bonuses?.damageBonus)}${special ? ` + ${special}` : ""}` : "",
  };
}

function getNpcAttackMainText(item, fallback) {
  const { count, name, bonus, damage } = getNpcAttackDisplayData(item);
  if (!name || !damage) return fallback;
  return `${count} ${name}${bonus ? ` ${bonus}` : ""} (${damage})`;
}

function localizeConfigValue(collection, key, fallback) {
  const value = globalThis.CONFIG?.SHADOWDARK?.[collection]?.[key];
  return value ? globalThis.game?.i18n?.localize?.(value) ?? fallback : fallback;
}

async function getPropertyNames(item) {
  if (typeof item.getPropertyItems === "function") {
    try {
      return Array.from(await item.getPropertyItems() ?? []).filter(Boolean).map(property => property.name).filter(Boolean);
    } catch (_error) {
      // Resolve individually below so one missing Property does not hide the rest.
    }
  }
  const properties = [];
  for (const property of Array.from(item.system?.properties ?? [])) {
    try {
      const resolved = property && typeof property === "object" ? property : await globalThis.fromUuid?.(property);
      const name = String(resolved?.name ?? resolved?.label ?? "").trim();
      if (name) properties.push(name);
    } catch (_error) {
      // Omit unavailable Property documents rather than exposing UUIDs.
    }
  }
  return properties;
}

async function getNpcAttackPropertiesText(item) {
  const ranges = Array.from(item.system?.ranges ?? []);
  const attackType = ranges.includes("close")
    ? localizeConfigValue("WEAPON_TYPES", "melee", "Melee")
    : localizeConfigValue("WEAPON_TYPES", "ranged", "Ranged");
  const rangeText = ranges.map(range => localizeConfigValue("RANGES", range, String(range ?? ""))).filter(Boolean).join("/");
  const properties = await getPropertyNames(item);
  return [attackType, rangeText, getNpcAttackDisplayData(item).damage, properties.join(", ")].filter(Boolean).join(" • ");
}

export { getNpcAttackDisplayData, getNpcAttackMainText, getNpcAttackPropertiesText };
