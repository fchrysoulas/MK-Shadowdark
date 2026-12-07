import {
  DEFAULT_PROFILE_ID,
  DEFAULT_PROFILES
} from "../group-sheet/encounters/constants.js";

const MODULE_ID = "mk-shadowdark";
const FEATURE_SETTINGS_TEMPLATE = `modules/${MODULE_ID}/templates/feature-settings.hbs`;

const FEATURE_MENUS = Object.freeze([
  {
    key: "renown", title: "MK_SHADOWDARK.menus.renown.title", hint: "MK_SHADOWDARK.menus.renown.hint",
    icon: "fas fa-trophy", settings: ["renownRulesEnabled"]
  },
  {
    key: "detailedWounds",
    title: "MK_SHADOWDARK.menus.detailedWounds.title",
    hint: "MK_SHADOWDARK.menus.detailedWounds.hint",
    icon: "fas fa-heart-crack",
    settings: ["detailedWoundsEnabled"]
  },
  {
    key: "initiative",
    title: "MK_SHADOWDARK.menus.initiative.title",
    hint: "MK_SHADOWDARK.menus.initiative.hint",
    icon: "fas fa-list-ol",
    settings: ["initiativeGroupEnemies", "initiativeDebug"]
  },
  {
    key: "morale",
    title: "MK_SHADOWDARK.menus.morale.title",
    hint: "MK_SHADOWDARK.menus.morale.hint",
    icon: "fas fa-flag",
    settings: ["moraleEnabled", "moraleVisibility", "moraleTokenHudControls", "moraleDebug"]
  }
]);

function settingExists(key) {
  return game.settings?.settings?.has(`${MODULE_ID}.${key}`) ?? false;
}

function registerSetting(key, definition) {
  if (settingExists(key)) return;
  const FormApplicationBase = globalThis.foundry?.appv1?.api?.FormApplication;
  game.settings.register(MODULE_ID, key, {
    ...definition,
    config: FormApplicationBase ? false : definition.config
  });
}

function localize(value) { return globalThis.game?.i18n?.localize?.(value) ?? String(value ?? ""); }

function settingDescriptor(key) {
  const definition = game.settings.settings.get(`${MODULE_ID}.${key}`);
  if (!definition) return null;
  const value = game.settings.get(MODULE_ID, key);
  const choices = typeof definition.choices === "function" ? definition.choices() : definition.choices;
  const isBoolean = definition.type === Boolean;
  const isNumber = definition.type === Number;
  const isSelect = Boolean(choices && Object.keys(choices).length);
  return {
    key,
    name: localize(definition.name ?? key).replace(/^.*?(?:\s\|\s|:\s*)/, ""),
    hint: localize(definition.hint ?? ""),
    value,
    isBoolean,
    isNumber,
    isSelect,
    isRange: isNumber && Boolean(definition.range),
    isFilePicker: Boolean(definition.filePicker),
    isTextarea: false,
    isColor: false,
    filePickerType: definition.filePicker,
    inputType: isNumber ? "number" : "text",
    dataType: isNumber ? "Number" : "String",
    range: definition.range ?? {},
    options: isSelect
      ? Object.entries(choices).map(([optionValue, label]) => ({
          value: optionValue,
          label: localize(label),
          selected: String(optionValue) === String(value)
        }))
      : []
  };
}

function registerMenus() {
  const FormApplicationBase = globalThis.foundry?.appv1?.api?.FormApplication;
  if (!FormApplicationBase) return;

  for (const feature of FEATURE_MENUS) {
    class FeatureSettingsForm extends FormApplicationBase {
      static get defaultOptions() {
        return foundry.utils.mergeObject(super.defaultOptions, {
          id: `${MODULE_ID}-${feature.key}-settings`,
          title: `MK-Shadowdark | ${localize(feature.title)}`,
          template: FEATURE_SETTINGS_TEMPLATE,
          width: 680,
          height: "auto",
          resizable: true,
          closeOnSubmit: true
        });
      }

      getData() {
        return {
          title: localize(feature.title),
          hint: localize(feature.hint),
          sections: [{
            title: "",
            settings: feature.settings.map(settingDescriptor).filter(Boolean)
          }]
        };
      }

      async _updateObject(_event, formData) {
        for (const key of feature.settings) {
          const definition = game.settings.settings.get(`${MODULE_ID}.${key}`);
          if (!definition) continue;
          let value = formData[key];
          if (definition.type === Boolean) value = value === true || value === "true" || value === "on" || value === 1;
          else if (definition.type === Number) value = Number(value);
          else value = String(value ?? "");
          await game.settings.set(MODULE_ID, key, value);
        }
      }
    }

    game.settings.registerMenu(MODULE_ID, `${feature.key}Settings`, {
      name: feature.title,
      label: "MK_SHADOWDARK.settings.configure",
      hint: feature.hint,
      icon: feature.icon,
      type: FeatureSettingsForm,
      restricted: true
    });
  }
}

Hooks.once("init", () => {
  registerSetting("renownRulesEnabled", {
    name: "MK_SHADOWDARK.settings.renownRulesEnabled.name",
    hint: "MK_SHADOWDARK.settings.renownRulesEnabled.hint",
    scope: "world", config: true, type: Boolean, default: false,
    onChange: () => game.modules?.get?.(MODULE_ID)?.api?.renown?.refresh?.()
  });
  registerSetting("detailedWoundsEnabled", {
    name: "MK_SHADOWDARK.settings.detailedWoundsEnabled.name",
    hint: "MK_SHADOWDARK.settings.detailedWoundsEnabled.hint",
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    onChange: () => {
      for (const app of Object.values(ui.windows ?? {})) {
        if (app?.actor || app?.object?.documentName === "Actor") app.render(false);
      }
    }
  });
  registerSetting("detailedWoundsMigrationVersion", {
    name: "MK_SHADOWDARK.settings.detailedWoundsMigrationVersion.name",
    scope: "world",
    config: false,
    type: Number,
    default: 0
  });
  registerSetting("damageTraitsMigrationVersion", {
    name: "MK_SHADOWDARK.settings.damageTraitsMigrationVersion.name",
    scope: "world",
    config: false,
    type: Number,
    default: 0
  });

  registerSetting("initiativeGroupEnemies", {
    name: "MK_SHADOWDARK.settings.initiativeGroupEnemies.name",
    hint: "MK_SHADOWDARK.settings.initiativeGroupEnemies.hint",
    scope: "world",
    config: true,
    type: Boolean,
    default: true
  });
  registerSetting("initiativeDebug", {
    name: "MK_SHADOWDARK.settings.initiativeDebug.name",
    hint: "MK_SHADOWDARK.settings.initiativeDebug.hint",
    scope: "world",
    config: true,
    type: Boolean,
    default: false
  });

  registerSetting("moraleEnabled", {
    name: "MK_SHADOWDARK.settings.moraleEnabled.name",
    hint: "MK_SHADOWDARK.settings.moraleEnabled.hint",
    scope: "world",
    config: true,
    type: Boolean,
    default: true
  });
  registerSetting("moraleVisibility", {
    name: "MK_SHADOWDARK.settings.moraleVisibility.name",
    hint: "MK_SHADOWDARK.settings.moraleVisibility.hint",
    scope: "world",
    config: true,
    type: String,
    default: "public",
    choices: {
      public: "MK_SHADOWDARK.settings.moraleVisibility.choices.public",
      gm: "MK_SHADOWDARK.settings.moraleVisibility.choices.gm"
    }
  });
  registerSetting("moraleTokenHudControls", {
    name: "MK_SHADOWDARK.settings.moraleTokenHudControls.name",
    hint: "MK_SHADOWDARK.settings.moraleTokenHudControls.hint",
    scope: "world",
    config: true,
    type: Boolean,
    default: true
  });
  registerSetting("moraleDebug", {
    name: "MK_SHADOWDARK.settings.moraleDebug.name",
    hint: "MK_SHADOWDARK.settings.moraleDebug.hint",
    scope: "world",
    config: true,
    type: Boolean,
    default: false
  });
  registerSetting("moraleMigrationVersion", {
    name: "MK_SHADOWDARK.settings.moraleMigrationVersion.name",
    scope: "world",
    config: false,
    type: Number,
    default: 0
  });

  registerSetting("corpseTokenEnabled", {
    name: "MK_SHADOWDARK.settings.corpseTokenEnabled.name",
    hint: "MK_SHADOWDARK.settings.corpseTokenEnabled.hint",
    scope: "world",
    config: true,
    type: Boolean,
    default: true
  });
  registerSetting("corpseTokenImage", {
    name: "MK_SHADOWDARK.settings.corpseTokenImage.name",
    hint: "MK_SHADOWDARK.settings.corpseTokenImage.hint",
    scope: "world",
    config: true,
    type: String,
    filePicker: "image",
    default: "",
    onChange: value => Hooks.callAll("mkShadowdarkCorpseImageSettingChanged", value)
  });
  registerSetting("corpseTokenOnlyNpcs", {
    name: "MK_SHADOWDARK.settings.corpseTokenOnlyNpcs.name",
    hint: "MK_SHADOWDARK.settings.corpseTokenOnlyNpcs.hint",
    scope: "world",
    config: true,
    type: Boolean,
    default: true
  });
  registerSetting("corpseTokenWidth", {
    name: "MK_SHADOWDARK.settings.corpseTokenWidth.name",
    hint: "MK_SHADOWDARK.settings.corpseTokenWidth.hint",
    scope: "world",
    config: true,
    type: Number,
    range: { min: 0.25, max: 6, step: 0.25 },
    default: 1
  });
  registerSetting("corpseTokenHeight", {
    name: "MK_SHADOWDARK.settings.corpseTokenHeight.name",
    hint: "MK_SHADOWDARK.settings.corpseTokenHeight.hint",
    scope: "world",
    config: true,
    type: Number,
    range: { min: 0.25, max: 6, step: 0.25 },
    default: 1
  });
  registerSetting("corpseTokenScale", {
    name: "MK_SHADOWDARK.settings.corpseTokenScale.name",
    hint: "MK_SHADOWDARK.settings.corpseTokenScale.hint",
    scope: "world",
    config: true,
    type: Number,
    range: { min: 0.1, max: 2, step: 0.05 },
    default: 0.7
  });
  registerSetting("corpseTokenAlignVisualBottom", {
    name: "MK_SHADOWDARK.settings.corpseTokenAlignVisualBottom.name",
    hint: "MK_SHADOWDARK.settings.corpseTokenAlignVisualBottom.hint",
    scope: "world",
    config: true,
    type: Boolean,
    default: true
  });
  registerSetting("corpseTokenYOffset", {
    name: "MK_SHADOWDARK.settings.corpseTokenYOffset.name",
    hint: "MK_SHADOWDARK.settings.corpseTokenYOffset.hint",
    scope: "world",
    config: true,
    type: Number,
    range: { min: -200, max: 200, step: 1 },
    default: 0
  });
  registerSetting("corpseTokenApplyDelayMs", {
    name: "MK_SHADOWDARK.settings.corpseTokenApplyDelayMs.name",
    hint: "MK_SHADOWDARK.settings.corpseTokenApplyDelayMs.hint",
    scope: "world",
    config: true,
    type: Number,
    range: { min: 0, max: 5000, step: 50 },
    default: 750
  });
  registerSetting("corpseTokenPostChatMessage", {
    name: "MK_SHADOWDARK.settings.corpseTokenPostChatMessage.name",
    hint: "MK_SHADOWDARK.settings.corpseTokenPostChatMessage.hint",
    scope: "world",
    config: true,
    type: Boolean,
    default: false
  });
  registerSetting("corpseTokenScanOnCanvasReady", {
    name: "MK_SHADOWDARK.settings.corpseTokenScanOnCanvasReady.name",
    hint: "MK_SHADOWDARK.settings.corpseTokenScanOnCanvasReady.hint",
    scope: "world",
    config: true,
    type: Boolean,
    default: false
  });
  registerSetting("corpseTokenAutoRestoreWhenHealed", {
    name: "MK_SHADOWDARK.settings.corpseTokenAutoRestoreWhenHealed.name",
    hint: "MK_SHADOWDARK.settings.corpseTokenAutoRestoreWhenHealed.hint",
    scope: "world",
    config: true,
    type: Boolean,
    default: true
  });
  registerSetting("corpseTokenDebug", {
    name: "MK_SHADOWDARK.settings.corpseTokenDebug.name",
    hint: "MK_SHADOWDARK.settings.corpseTokenDebug.hint",
    scope: "world",
    config: true,
    type: Boolean,
    default: false
  });
  registerSetting("corpseTokenMigrationVersion", {
    name: "MK_SHADOWDARK.settings.corpseTokenMigrationVersion.name",
    scope: "world",
    config: false,
    type: Number,
    default: 0
  });

  registerSetting("encounterEngineEnabled", {
    name: "MK_SHADOWDARK.settings.encounterEngineEnabled.name",
    hint: "MK_SHADOWDARK.settings.encounterEngineEnabled.hint",
    scope: "world",
    config: false,
    type: Boolean,
    default: true
  });
  registerSetting("encounterEngineDefaultTableUuid", {
    name: "MK_SHADOWDARK.settings.encounterEngineDefaultTableUuid.name",
    hint: "MK_SHADOWDARK.settings.encounterEngineDefaultTableUuid.hint",
    scope: "world",
    config: false,
    type: String,
    default: ""
  });
  registerSetting("encounterEngineDefaultProfile", {
    name: "MK_SHADOWDARK.settings.encounterEngineDefaultProfile.name",
    hint: "MK_SHADOWDARK.settings.encounterEngineDefaultProfile.hint",
    scope: "world",
    config: false,
    type: String,
    default: DEFAULT_PROFILE_ID
  });
  registerSetting("encounterEngineWhisperToGm", {
    name: "MK_SHADOWDARK.settings.encounterEngineWhisperToGm.name",
    hint: "MK_SHADOWDARK.settings.encounterEngineWhisperToGm.hint",
    scope: "world",
    config: false,
    type: Boolean,
    default: true
  });
  registerSetting("encounterEngineShowDice3d", {
    name: "MK_SHADOWDARK.settings.encounterEngineShowDice3d.name",
    hint: "MK_SHADOWDARK.settings.encounterEngineShowDice3d.hint",
    scope: "world",
    config: false,
    type: Boolean,
    default: false
  });
  registerSetting("encounterEngineProfiles", {
    name: "MK_SHADOWDARK.settings.encounterEngineProfiles.name",
    hint: "MK_SHADOWDARK.settings.encounterEngineProfiles.hint",
    scope: "world",
    config: false,
    type: String,
    default: JSON.stringify(DEFAULT_PROFILES, null, 2)
  });
  registerMenus();
});
