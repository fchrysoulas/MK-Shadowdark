export function localize(value) {
  if (!value) return "";
  return globalThis.game?.i18n?.localize?.(value) ?? value;
}

export function settingLabel(name) {
  // The catalog uses " | " between the native settings category and the form label.
  return localize(name).replace(/^.*?\s\|\s/, "");
}

export function featureWindowTitle(titleKey) {
  const feature = localize(titleKey);
  const key = "MK_SHADOWDARK.menus.windowTitle";
  const title = globalThis.game?.i18n?.format?.(key, { feature });
  return title && title !== key ? title : `MK-Shadowdark | ${feature}`;
}
