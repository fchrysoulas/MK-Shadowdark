import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const english = JSON.parse(readFileSync(new URL("../lang/en.json", import.meta.url), "utf8"));

function registerSettings(source, translations = english) {
  const definitions = new Map(), menus = new Map(), stored = new Map();
  const context = {
    console: { log() {}, warn() {} }, Boolean, String, Number,
    Hooks: { once: (_name, callback) => callback() },
    foundry: { appv1: { api: { FormApplication: class { static defaultOptions = {}; } } },
      utils: { mergeObject: (target, changes) => ({ ...target, ...changes }) } },
    game: { i18n: { localize: key => translations[key] ?? key, lang: "en" }, modules: new Map(),
      settings: { settings: definitions,
        register: (scope, key, value) => definitions.set(`${scope}.${key}`, value),
        registerMenu: (_scope, key, value) => menus.set(key, value),
        get: (scope, key) => stored.get(`${scope}.${key}`) ?? definitions.get(`${scope}.${key}`)?.default,
        set: async (scope, key, value) => stored.set(`${scope}.${key}`, value),
      },
    },
  };
  // The secondary registry's two imported defaults only initialize hidden compatibility storage.
  vm.runInNewContext(source.replace(/^import[\s\S]*?from "[^"]+";\s*/, ""), { ...context, DEFAULT_PROFILE_ID: "default", DEFAULT_PROFILES: [], getSupportReportMenuDefinition: () => null });
  return { definitions, menus, stored };
}

for (const name of ["settings", "feature-settings"]) {
  const source = readFileSync(new URL(`../scripts/libs/${name}.js`, import.meta.url), "utf8");
  test(`${name} localizes native and custom configuration without changing stored identifiers or values`, async () => {
    const runtime = registerSettings(source);
    for (const [key, definition] of runtime.definitions) {
      assert.ok(Object.hasOwn(english, definition.name), `${key} has a name translation`);
      if (definition.hint) assert.ok(Object.hasOwn(english, definition.hint), `${key} has a hint translation`);
      assert.ok(["world", "client"].includes(definition.scope));
    }
    for (const menu of runtime.menus.values()) {
      assert.ok(Object.hasOwn(english, menu.name));
      const form = new menu.type();
      const data = form.getData();
      assert.ok(data.title && !data.title.startsWith("MK_SHADOWDARK."));
      assert.ok(!data.hint.startsWith("MK_SHADOWDARK."));
      for (const section of data.sections) {
        assert.ok(!section.title.startsWith("MK_SHADOWDARK."));
        for (const setting of section.settings) {
          assert.ok(!setting.name.startsWith("MK_SHADOWDARK."));
          assert.ok(!setting.hint.startsWith("MK_SHADOWDARK."));
          for (const option of setting.options) assert.ok(!option.label.startsWith("MK_SHADOWDARK."));
        }
      }
    }
    const translated = registerSettings(source, new Proxy(english, { get: (target, key) => target[key] ? "Translated " + target[key] : undefined }));
    for (const menu of translated.menus.values()) assert.match(new menu.type().getData().title, /^Translated /);
    assert.deepEqual([...translated.definitions.keys()], [...runtime.definitions.keys()]);
    for (const [key, definition] of runtime.definitions) assert.deepEqual(translated.definitions.get(key).default, definition.default);
  });
}
