import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const english = JSON.parse(readFileSync(new URL("../lang/en.json", import.meta.url), "utf8"));
const scope = "mk-shadowdark";
let sequence = 0;

async function registerSettings({ translations = {}, native = false, stored = new Map() } = {}) {
  const definitions = new Map(), menus = new Map();
  const localize = key => translations[key] ?? english[key] ?? key;
  globalThis.Hooks = { once: (name, callback) => { if (name === "init") callback(); } };
  globalThis.foundry = {
    appv1: { api: { FormApplication: native ? undefined : class { static defaultOptions = {}; } } },
    utils: { mergeObject: (target, changes) => ({ ...target, ...changes }) },
  };
  globalThis.game = {
    i18n: { localize, lang: "en", format: (key, args) => localize(key).replace(/{(\w+)}/g, (_, field) => args[field]) },
    modules: new Map(), tables: [{ uuid: "RollTable.weather", name: "MK_SHADOWDARK.settings.save" }],
    settings: {
      settings: definitions,
      register: (id, key, value) => definitions.set(id + "." + key, value),
      registerMenu: (_id, key, value) => menus.set(key, value),
      get: (id, key) => stored.get(id + "." + key) ?? definitions.get(id + "." + key)?.default,
      set: async (id, key, value) => stored.set(id + "." + key, value),
    },
  };
  for (const name of ["settings", "feature-settings"]) {
    await import(new URL("../scripts/libs/" + name + ".js?test=" + sequence++, import.meta.url));
  }
  return { definitions, menus, stored };
}

test("legacy encounter values survive registration and reroll profiles remain hidden and readable", async () => {
  const legacyValues = [
    [scope + ".encounterEngineEnabled", false],
    [scope + ".encounterEngineDefaultProfile", "custom"],
    [scope + ".encounterEngineProfiles", JSON.stringify({ custom: { name: "Custom rules" } })],
  ];
  const stored = new Map(legacyValues);
  const { definitions } = await registerSettings({ native: true, stored });
  assert.equal(definitions.has(scope + ".encounterEngineEnabled"), false);
  assert.equal(definitions.has(scope + ".encounterEngineDefaultProfile"), false);
  assert.equal(definitions.get(scope + ".encounterEngineProfiles").config, false);
  assert.equal(JSON.parse(game.settings.get(scope, "encounterEngineProfiles")).custom.name, "Custom rules");
  assert.deepEqual([...stored], legacyValues);
});

test("all registered settings, static choices and configuration menus have English catalog entries", async () => {
  const { definitions, menus } = await registerSettings();
  for (const [id, setting] of definitions) {
    for (const key of [setting.name, setting.hint, ...Object.values(setting.choices ?? {})].filter(Boolean)) {
      assert.ok(english[key]?.trim(), id + " lacks a translation for " + key);
    }
    assert.ok(["world", "client"].includes(setting.scope));
  }
  assert.ok(menus.has("supportReport"));
  for (const [id, menu] of menus) {
    for (const key of [menu.name, menu.hint, menu.label]) assert.ok(english[key]?.trim(), id + ": " + key);
    if (id === "supportReport") continue;
    const data = new menu.type().getData();
    for (const section of data.sections) {
      const fields = [data.title, data.hint, section.title];
      for (const setting of section.settings) {
        fields.push(setting.name, setting.hint, ...setting.options.filter(o => o.value !== "RollTable.weather").map(o => o.label));
      }
      for (const text of fields) assert.doesNotMatch(text, /MK_SHADOWDARK\./);
    }
  }
});

test("native and custom forms use translated labels and retain stored values", async () => {
  const translations = {
    "MK_SHADOWDARK.menus.windowTitle": "{feature} — configuración",
    "MK_SHADOWDARK.menus.groupSheet.title": "Grupo",
    "MK_SHADOWDARK.menus.morale.title": "Moral",
    "MK_SHADOWDARK.menus.groupSheet.hint": "Configurar el grupo.",
    "MK_SHADOWDARK.menus.sections.general": "Generalidades",
    "MK_SHADOWDARK.settings.enableGroupActors.name": "Grupo: activar fichas",
    "MK_SHADOWDARK.settings.enableGroupActors.hint": "Mostrar las fichas del grupo.",
    "MK_SHADOWDARK.settings.moraleVisibility.name": "Moral | Tirada: visibilidad",
    "MK_SHADOWDARK.settings.selectRollTable": "Elegir una tabla",
    "MK_SHADOWDARK.settings.save": "Guardar",
    "MK_SHADOWDARK.sheetTheme.light": "Claro",
  };
  const native = await registerSettings({ translations, native: true });
  assert.equal(native.menus.size, 0);
  const def = native.definitions.get(scope + ".enableGroupActors");
  assert.equal(def.config, true);
  assert.equal(game.i18n.localize(def.name), "Grupo: activar fichas");
  const { menus, definitions, stored } = await registerSettings({ translations });
  for (const [id, setting] of definitions) {
    const original = native.definitions.get(id);
    assert.deepEqual([setting.name, setting.scope, setting.default], [original.name, original.scope, original.default]);
  }
  stored.set(scope + ".groupSheetWeatherTemperatureTable", "RollTable.weather");
  const menu = menus.get("groupSheetSettings");
  const form = new menu.type();
  const data = form.getData();
  assert.equal(menu.type.defaultOptions.title, "Grupo — configuración");
  assert.equal(data.hint, "Configurar el grupo.");
  assert.equal(data.sections[0].title, "Generalidades");
  const settings = new Map(data.sections.flatMap(section => section.settings.map(s => [s.key, s])));
  assert.equal(settings.get("enableGroupActors").name, "Grupo: activar fichas");
  assert.equal(settings.get("enableGroupActors").hint, "Mostrar las fichas del grupo.");
  assert.equal(settings.get("groupSheetTheme").options.find(o => o.value === "light").label, "Claro");
  assert.deepEqual(settings.get("groupSheetWeatherTemperatureTable").options, [
    { value: "", label: "Elegir una tabla", selected: false },
    { value: "RollTable.weather", label: "MK_SHADOWDARK.settings.save", selected: true },
  ]);
  const morale = menus.get("moraleSettings");
  assert.equal(morale.type.defaultOptions.title, "Moral — configuración");
  const moraleForm = new morale.type();
  const rows = moraleForm.getData().sections[0].settings;
  assert.equal(rows.find(s => s.key === "moraleVisibility").name, "Tirada: visibilidad");
  await moraleForm._updateObject(null, Object.fromEntries(rows.map(s => [s.key, s.value])));
  assert.equal(stored.get(scope + ".moraleVisibility"), definitions.get(scope + ".moraleVisibility").default);
});
