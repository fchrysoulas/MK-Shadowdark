import { getSupportReportMenuDefinition } from "../support-report/support-report.js";
import { featureWindowTitle, localize, settingLabel } from "./settings-localization.js";

(() => {
  const MODULE_ID = "mk-shadowdark";
  const SUBMODULE = "Settings";
  const FEATURE_SETTINGS_TEMPLATE = `modules/${MODULE_ID}/templates/feature-settings.hbs`;

  const FEATURE_SETTINGS = [
    {
      key: "autoDamage",
      title: "MK_SHADOWDARK.menus.autoDamage.title",
      hint: "MK_SHADOWDARK.menus.autoDamage.hint",
      icon: "fas fa-heart-crack",
      settings: ["autoDamageEnabled", "damageTraitsEnabled", "autoDamageGMOnly", "autoDamageShakeTokens", "sunderingDecisionSeconds", "autoDamageDelayMs", "autoDamageDebug"]
    },
    {
      key: "tokenShadows",
      title: "MK_SHADOWDARK.menus.tokenShadows.title",
      hint: "MK_SHADOWDARK.menus.tokenShadows.hint",
      icon: "fas fa-circle-half-stroke",
      settings: ["tokenShadowsEnabled", "tokenShadowWidthFactor", "tokenShadowHeightGridFactor", "tokenShadowOffsetYFactor", "tokenShadowAlpha", "tokenShadowBlur", "tokenShadowBlurQuality"]
    },
    {
      key: "deathTimer",
      title: "MK_SHADOWDARK.menus.deathTimer.title",
      hint: "MK_SHADOWDARK.menus.deathTimer.hint",
      icon: "fas fa-hourglass-half",
      settings: ["deathTimerEnabled", "deathTimerIcon", "deathTimerDebug"]
    },
    {
      key: "editableQuantity",
      title: "MK_SHADOWDARK.menus.editableQuantity.title",
      hint: "MK_SHADOWDARK.menus.editableQuantity.hint",
      icon: "fas fa-pen-to-square",
      settings: ["editableQtyEnabled"]
    },
    {
      key: "quickdraw",
      title: "MK_SHADOWDARK.menus.quickdraw.title",
      hint: "MK_SHADOWDARK.menus.quickdraw.hint",
      icon: "fas fa-bolt",
      settings: ["quickdrawEnabled", "quickdrawIconEnabled", "quickdrawAutoSort", "quickdrawLimit", "characterSheetTweaksHighlightEquipped", "debug"]
    },
    {
      key: "characterSheet",
      title: "MK_SHADOWDARK.menus.characterSheet.title",
      hint: "MK_SHADOWDARK.menus.characterSheet.hint",
      icon: "fas fa-address-card",
      width: 850,
      height: 720,
      settings: [
        "characterSheetTweaksEnabled", "attackWeaponPropertiesEnabled", "sheetStyleEditorEnabled", "sheetStyleEditorCss",
        "characterSheetTweaksBustPortrait",
        "characterSheetTweaksHeaderBackgroundImage", "characterSheetTweaksDebug"
      ],
      sections: [
        {
          title: "MK_SHADOWDARK.menus.sections.general",
          settings: ["characterSheetTweaksEnabled", "attackWeaponPropertiesEnabled", "sheetStyleEditorEnabled"]
        },
        {
          title: "MK_SHADOWDARK.menus.sections.appearance",
          settings: ["characterSheetTweaksBustPortrait", "characterSheetTweaksHeaderBackgroundImage"]
        },
        {
          title: "MK_SHADOWDARK.menus.sections.advanced",
          settings: ["sheetStyleEditorCss", "characterSheetTweaksDebug"]
        }
      ]
    },
    {
      key: "paperChat",
      title: "MK_SHADOWDARK.menus.paperChat.title",
      hint: "MK_SHADOWDARK.menus.paperChat.hint",
      icon: "fas fa-scroll",
      width: 850,
      height: 660,
      settings: [
        "paperChatEnabled", "paperChatStyle", "paperChatApplyToCharacterSheets",
        "paperChatStyleEditorEnabled", "paperChatEditorCss"
      ],
      sections: [
        {
          title: "MK_SHADOWDARK.menus.sections.general",
          settings: [
            "paperChatEnabled", "paperChatStyle", "paperChatApplyToCharacterSheets",
            "paperChatStyleEditorEnabled"
          ]
        },
        {
          title: "MK_SHADOWDARK.menus.sections.advanced",
          settings: ["paperChatEditorCss"]
        }
      ]
    },
    {
      key: "journalSheet",
      title: "MK_SHADOWDARK.menus.journalSheet.title",
      hint: "MK_SHADOWDARK.menus.journalSheet.hint",
      icon: "fas fa-book-open",
      settings: ["journalSheetEnabled", "journalSheetDefault"]
    },
    {
      key: "summaryBar",
      title: "MK_SHADOWDARK.menus.summaryBar.title",
      hint: "MK_SHADOWDARK.menus.summaryBar.hint",
      icon: "fas fa-chart-simple",
      settings: [
        "characterSheetTweaksSummaryBar", "characterSheetTweaksBarElements", "characterSheetTweaksRestMode",
        "characterSheetTweaksFontScale",
        "characterSheetTweaksBarValueFontSize", "characterSheetTweaksBarButtonRadius", "characterSheetTweaksBarButtonScale",
        "summaryBarDebug"
      ]
    },
    {
      key: "focusTracker",
      title: "MK_SHADOWDARK.menus.focusTracker.title",
      hint: "MK_SHADOWDARK.menus.focusTracker.hint",
      icon: "fas fa-brain",
      settings: [
        "focusTrackerEnabled", "focusTrackerTurnReminders", "focusTrackerDamagePrompts",
        "focusTrackerSummaryBar", "focusTrackerTokenHud", "focusTrackerDefaultCapacity", "focusTrackerDebug"
      ],
      sections: [
        {
          title: "MK_SHADOWDARK.menus.sections.automation",
          settings: ["focusTrackerEnabled", "focusTrackerTurnReminders", "focusTrackerDamagePrompts"]
        },
        {
          title: "MK_SHADOWDARK.menus.sections.display",
          settings: ["focusTrackerSummaryBar", "focusTrackerTokenHud"]
        },
        {
          title: "MK_SHADOWDARK.menus.sections.capacity_and_diagnostics",
          settings: ["focusTrackerDefaultCapacity", "focusTrackerDebug"]
        }
      ]
    },
    {
      key: "equipmentHands",
      title: "MK_SHADOWDARK.menus.equipmentHands.title",
      hint: "MK_SHADOWDARK.menus.equipmentHands.hint",
      icon: "fas fa-hand",
      settings: ["equipmentHandsEnabled", "equipmentHandsMode", "equipmentHandsMaxHands", "equipmentHandsAllowDualWield", "equipmentHandsIgnoreStashed", "equipmentHandsDebug"]
    },
    {
      key: "tokenEquipment",
      title: "MK_SHADOWDARK.menus.tokenEquipment.title",
      hint: "MK_SHADOWDARK.menus.tokenEquipment.hint",
      icon: "fas fa-hand-holding",
      width: 760,
      height: 760,
      settings: [
        "tokenEquipmentEnabled", "tokenEquipmentVisibility", "tokenEquipmentClickAction", "tokenEquipmentShowQuickdraw",
        "tokenEquipmentBorderEnabled", "tokenEquipmentBorderWidth",
        "tokenEquipmentHeldBorderColor", "tokenEquipmentQuickdrawBorderColor",
        "tokenEquipmentHeldScale", "tokenEquipmentHeldOpacity", "tokenEquipmentHeldAnchor",
        "tokenEquipmentHeldOffsetX", "tokenEquipmentHeldOffsetY",
        "tokenEquipmentQuickdrawScale", "tokenEquipmentQuickdrawOpacity",
        "tokenEquipmentQuickdrawPadding", "tokenEquipmentQuickdrawAnchor",
        "tokenEquipmentQuickdrawOffsetX", "tokenEquipmentQuickdrawOffsetY", "tokenEquipmentDebug"
      ],
      sections: [
        {
          title: "MK_SHADOWDARK.menus.sections.general",
          settings: [
            "tokenEquipmentEnabled", "tokenEquipmentVisibility",
            "tokenEquipmentClickAction", "tokenEquipmentShowQuickdraw"
          ]
        },
        {
          title: "MK_SHADOWDARK.menus.sections.icon_frames",
          settings: [
            "tokenEquipmentBorderEnabled", "tokenEquipmentBorderWidth",
            "tokenEquipmentHeldBorderColor", "tokenEquipmentQuickdrawBorderColor"
          ]
        },
        {
          title: "MK_SHADOWDARK.menus.sections.held_items",
          settings: [
            "tokenEquipmentHeldScale", "tokenEquipmentHeldOpacity",
            "tokenEquipmentHeldAnchor",
            "tokenEquipmentHeldOffsetX", "tokenEquipmentHeldOffsetY"
          ]
        },
        {
          title: "MK_SHADOWDARK.menus.sections.quickdraw_items",
          settings: [
            "tokenEquipmentQuickdrawScale", "tokenEquipmentQuickdrawOpacity",
            "tokenEquipmentQuickdrawPadding",
            "tokenEquipmentQuickdrawAnchor",
            "tokenEquipmentQuickdrawOffsetX", "tokenEquipmentQuickdrawOffsetY"
          ]
        },
        {
          title: "MK_SHADOWDARK.menus.sections.diagnostics",
          settings: ["tokenEquipmentDebug"]
        }
      ]
    },

    {
      key: "groupSheet",
      title: "MK_SHADOWDARK.menus.groupSheet.title",
      hint: "MK_SHADOWDARK.menus.groupSheet.hint",
      icon: "fas fa-users",
      settings: [
        "enableGroupActors", "groupEncountersEnabled", "groupSheetTheme", "boatSheetTheme", "bastionSheetTheme", "groupSheetAssignedTokenSize", "groupSheetMemberPortraitSize", "groupSheetActivityColumns", "groupSheetCampingFoodKeywords",
        "groupSheetCampingTorchKeywords", "groupSheetTabBackgroundTraveling", "groupSheetTabBackgroundCamping", "groupSheetTabBackgroundInventory",
        "groupSheetTabBackgroundHirelings", "groupSheetTabBackgroundMounts", "groupSheetTravelProgressDurationMs",
        "groupSheetWeatherTemperatureTable", "groupSheetWeatherWindSpeedTable"
      ],
      sections: [
        {
          title: "MK_SHADOWDARK.menus.sections.general",
          settings: ["enableGroupActors", "groupEncountersEnabled", "groupSheetAssignedTokenSize", "groupSheetMemberPortraitSize", "groupSheetActivityColumns"]
        },
        {
          title: "MK_SHADOWDARK.sheetTheme.appearance",
          settings: ["groupSheetTheme", "boatSheetTheme", "bastionSheetTheme"]
        },
        {
          title: "MK_SHADOWDARK.menus.sections.camping",
          settings: ["groupSheetCampingFoodKeywords", "groupSheetCampingTorchKeywords"]
        },
        {
          title: "MK_SHADOWDARK.menus.sections.tab_backgrounds",
          settings: [
            "groupSheetTabBackgroundTraveling", "groupSheetTabBackgroundCamping", "groupSheetTabBackgroundInventory",
            "groupSheetTabBackgroundHirelings", "groupSheetTabBackgroundMounts"
          ]
        },
        {
          title: "MK_SHADOWDARK.menus.sections.travel_and_weather",
          settings: ["groupSheetTravelProgressDurationMs", "groupSheetWeatherTemperatureTable", "groupSheetWeatherWindSpeedTable"]
        }
      ]
    },
    {
      key: "targetingAutomation",
      title: "MK_SHADOWDARK.menus.targetingAutomation.title",
      hint: "MK_SHADOWDARK.menus.targetingAutomation.hint",
      icon: "fas fa-crosshairs",
      settings: ["targetingAssistantEnabled", "targetedSpellDcEnabled", "spellEffectsEnabled"]
    },
    {
      key: "utilityRuntimes",
      title: "MK_SHADOWDARK.menus.utilityRuntimes.title",
      hint: "MK_SHADOWDARK.menus.utilityRuntimes.hint",
      icon: "fas fa-toolbox",
      settings: ["chatReportingEnabled", "torchAttackEnabled", "automatedAnimationsCompatibilityEnabled"]
    },
    {
      key: "corpseToken",
      title: "MK_SHADOWDARK.menus.corpseToken.title",
      hint: "MK_SHADOWDARK.menus.corpseToken.hint",
      icon: "fas fa-skull",
      settings: [
        "corpseTokenEnabled", "corpseTokenImage", "corpseTokenOnlyNpcs", "corpseTokenWidth", "corpseTokenHeight",
        "corpseTokenScale", "corpseTokenAlignVisualBottom", "corpseTokenYOffset", "corpseTokenApplyDelayMs",
        "corpseTokenPostChatMessage", "corpseTokenScanOnCanvasReady", "corpseTokenAutoRestoreWhenHealed", "corpseTokenDebug"
      ]
    }
  ];

  function getModuleVersion() {
    const mod = game.modules.get(MODULE_ID);
    return mod?.version ?? mod?.data?.version ?? "unknown";
  }

  function log(...args) {
    console.log(`${MODULE_ID} v${getModuleVersion()} | ${SUBMODULE} |`, ...args);
  }

  function settingExists(key) {
    return game.settings?.settings?.has(`${MODULE_ID}.${key}`);
  }

  function registerSetting(key, data) {
    if (settingExists(key)) {
      console.warn(`${MODULE_ID} v${getModuleVersion()} | ${SUBMODULE} | Setting already registered: ${key}`);
      return;
    }

    game.settings.register(MODULE_ID, key, {
      ...data,
      // Keep the native settings visible if no compatible submenu application
      // class is available. This prevents a failed custom UI from hiding every
      // module setting.
      config: FeatureSettingsForm ? false : data.config
    });
  }

  function settingDescriptor(key) {
    const setting = game.settings.settings.get(`${MODULE_ID}.${key}`);
    if (!setting) return null;

    const value = game.settings.get(MODULE_ID, key);
    // Dynamic choices supply display text, including world document names.
    const dynamicChoices = typeof setting.choices === "function";
    const choices = dynamicChoices ? setting.choices() : setting.choices;
    const isBoolean = setting.type === Boolean;
    const isNumber = setting.type === Number;
    const isColor = ["tokenEquipmentHeldBorderColor", "tokenEquipmentQuickdrawBorderColor"].includes(key);
    const isSelect = Boolean(choices && Object.keys(choices).length);
    const options = isSelect
      ? Object.entries(choices).map(([optionValue, optionLabel]) => ({
          value: optionValue,
          label: dynamicChoices ? optionLabel : localize(optionLabel),
          selected: String(optionValue) === String(value)
        }))
      : [];

    return {
      key,
      name: settingLabel(setting.name),
      hint: localize(setting.hint),
      value,
      isBoolean,
      isNumber,
      isSelect,
      isRange: isNumber && Boolean(setting.range),
      isFilePicker: Boolean(setting.filePicker),
      isTextarea: ["sheetStyleEditorCss", "paperChatEditorCss"].includes(key),
      isColor,
      filePickerType: setting.filePicker,
      inputType: isColor ? "color" : isNumber ? "number" : "text",
      dataType: isNumber ? "Number" : "String",
      range: setting.range ?? {},
      options
    };
  }

  function featureSections(feature) {
    const sections = Array.isArray(feature.sections) && feature.sections.length
      ? feature.sections
      : [{ title: "", settings: feature.settings }];

    return sections.map(section => ({
      title: localize(section.title ?? ""),
      settings: section.settings.map(settingDescriptor).filter(Boolean)
    }));
  }

  const FormApplicationBase = globalThis.foundry?.appv1?.api?.FormApplication;

  const FeatureSettingsForm = FormApplicationBase ? class extends FormApplicationBase {
    static feature = null;

    static get defaultOptions() {
      return foundry.utils.mergeObject(super.defaultOptions, {
        id: `${MODULE_ID}-${this.feature.key}-settings`,
        title: featureWindowTitle(this.feature.title),
        template: FEATURE_SETTINGS_TEMPLATE,
        width: this.feature.width ?? 680,
        height: this.feature.height ?? "auto",
        resizable: true,
        closeOnSubmit: true
      });
    }

    getData() {
      const feature = this.constructor.feature;
      return {
        title: localize(feature.title),
        hint: localize(feature.hint),
        sections: featureSections(feature)
      };
    }

    activateListeners(html) {
      super.activateListeners(html);
      html.find('input[type="range"]').on("input", event => {
        event.currentTarget.closest(".mk-range-control")?.querySelector(".range-value")?.replaceChildren(event.currentTarget.value);
      });
    }

    async _updateObject(_event, formData) {
      const feature = this.constructor.feature;

      for (const key of feature.settings) {
        const setting = game.settings.settings.get(`${MODULE_ID}.${key}`);
        if (!setting) continue;

        let value = formData[key];
        if (setting.type === Boolean) value = value === true || value === "true" || value === "on" || value === 1;
        else if (setting.type === Number) value = Number(value);
        else value = String(value ?? "");

        await game.settings.set(MODULE_ID, key, value);
      }
    }
  } : null;

  function registerFeatureMenus() {
    if (!FeatureSettingsForm) {
      console.warn(`${MODULE_ID} v${getModuleVersion()} | ${SUBMODULE} | FormApplication unavailable; using native settings controls.`);
      return;
    }

    const sortedFeatures = [...FEATURE_SETTINGS].sort((left, right) => (
      localize(left.title).localeCompare(localize(right.title), game.i18n?.lang, { sensitivity: "base" })
    ));

    for (const feature of sortedFeatures) {
      class FeatureMenu extends FeatureSettingsForm {}
      FeatureMenu.feature = feature;

      game.settings.registerMenu(MODULE_ID, `${feature.key}Settings`, {
        name: feature.title,
        label: "MK_SHADOWDARK.settings.configure",
        hint: feature.hint,
        icon: feature.icon,
        type: FeatureMenu,
        restricted: true
      });
    }
  }

  function refreshTokenShadowsNow() {
    try {
      if (!canvas?.ready || !canvas.tokens) return;

      const apiRefresh = game.modules.get(MODULE_ID)?.api?.refreshTokenShadows;
      if (typeof apiRefresh === "function") {
        apiRefresh();
        return;
      }

      canvas.tokens.placeables.forEach(token => token.refresh());
    } catch (err) {
      console.error(`${MODULE_ID} v${getModuleVersion()} | ${SUBMODULE} | refreshTokenShadowsNow error`, err);
    }
  }

  function refreshOpenActorSheets() {
    try {
      for (const app of Object.values(ui.windows ?? {})) {
        if (app?.actor || app?.object?.documentName === "Actor") {
          app.render(false);
        }
      }
    } catch (err) {
      console.error(`${MODULE_ID} v${getModuleVersion()} | ${SUBMODULE} | refreshOpenActorSheets error`, err);
    }
  }

  function refreshFocusTrackerUi() {
    refreshOpenActorSheets();
    try {
      void game.modules.get(MODULE_ID)?.api?.focus?.syncTokenIcons?.();
    } catch (err) {
      console.error(`${MODULE_ID} v${getModuleVersion()} | ${SUBMODULE} | refreshFocusTrackerUi error`, err);
    }
  }

  function weatherRollTableChoices() {
    const choices = { "": localize("MK_SHADOWDARK.settings.selectRollTable") };
    const tables = Array.from(game.tables ?? []).sort((left, right) => (
      String(left.name ?? "").localeCompare(String(right.name ?? ""), game.i18n?.lang, { sensitivity: "base" })
    ));

    for (const table of tables) {
      if (table?.uuid) choices[table.uuid] = table.name;
    }

    return choices;
  }

  function refreshTokenEquipmentUi() {
    try {
      game.modules.get(MODULE_ID)?.api?.tokenEquipment?.refreshAll?.();
    } catch (err) {
      console.error(`${MODULE_ID} v${getModuleVersion()} | ${SUBMODULE} | refreshTokenEquipmentUi error`, err);
    }
  }

  function refreshPaperChat() {
    globalThis.MKShadowdarkPaperChat?.applyPaperChat?.();
    globalThis.MKShadowdarkChatStyleEditor?.syncAvailability?.();
    refreshOpenActorSheets();
  }

  Hooks.once("init", () => {
    log("registering settings");

    /* -------------------- */
    /* Journal Sheet        */
    /* -------------------- */

    registerSetting("journalSheetEnabled", {
      name: "MK_SHADOWDARK.settings.journalSheetEnabled.name",
      hint: "MK_SHADOWDARK.settings.journalSheetEnabled.hint",
      scope: "world",
      config: true,
      type: Boolean,
      default: true,
      onChange: value => globalThis.MKShadowdarkJournalSheet?.setEnabled?.(value)
    });

    registerSetting("journalSheetDefault", {
      name: "MK_SHADOWDARK.settings.journalSheetDefault.name",
      hint: "MK_SHADOWDARK.settings.journalSheetDefault.hint",
      scope: "world",
      config: true,
      type: Boolean,
      default: true,
      onChange: value => globalThis.MKShadowdarkJournalSheet?.setDefault?.(value)
    });

    /* -------------------- */
    /* Paper Chat           */
    /* -------------------- */

    registerSetting("paperChatEnabled", {
      name: "MK_SHADOWDARK.settings.paperChatEnabled.name",
      hint: "MK_SHADOWDARK.settings.paperChatEnabled.hint",
      scope: "world",
      config: true,
      type: Boolean,
      default: true,
      onChange: refreshPaperChat
    });

    registerSetting("paperChatStyle", {
      name: "MK_SHADOWDARK.settings.paperChatStyle.name",
      hint: "MK_SHADOWDARK.settings.paperChatStyle.hint",
      scope: "world",
      config: true,
      type: String,
      default: "parchment-scroll",
      choices: {
        "parchment-scroll": "MK_SHADOWDARK.settings.paperChatStyle.choices.parchment-scroll",
        "clean-parchment": "MK_SHADOWDARK.settings.paperChatStyle.choices.clean-parchment",
        "dark-grimoire": "MK_SHADOWDARK.settings.paperChatStyle.choices.dark-grimoire",
        "torn-field-note": "MK_SHADOWDARK.settings.paperChatStyle.choices.torn-field-note",
        "illuminated-manuscript": "MK_SHADOWDARK.settings.paperChatStyle.choices.illuminated-manuscript",
        "dungeon-ledger": "MK_SHADOWDARK.settings.paperChatStyle.choices.dungeon-ledger",
        "crimson-dispatch": "MK_SHADOWDARK.settings.paperChatStyle.choices.crimson-dispatch",
        "moonlit-arcana": "MK_SHADOWDARK.settings.paperChatStyle.choices.moonlit-arcana",
        "obsidian-sun": "MK_SHADOWDARK.settings.paperChatStyle.choices.obsidian-sun",
        "tyrants-decree": "MK_SHADOWDARK.settings.paperChatStyle.choices.tyrants-decree",
        "silt-sea-chart": "MK_SHADOWDARK.settings.paperChatStyle.choices.silt-sea-chart",
        "bloodsand-arena": "MK_SHADOWDARK.settings.paperChatStyle.choices.bloodsand-arena"
      },
      onChange: refreshPaperChat
    });

    registerSetting("paperChatStyleEditorEnabled", {
      name: "MK_SHADOWDARK.settings.paperChatStyleEditorEnabled.name",
      hint: "MK_SHADOWDARK.settings.paperChatStyleEditorEnabled.hint",
      scope: "world",
      config: true,
      type: Boolean,
      default: true,
      onChange: refreshPaperChat
    });

    registerSetting("paperChatApplyToCharacterSheets", {
      name: "MK_SHADOWDARK.settings.paperChatApplyToCharacterSheets.name",
      hint: "MK_SHADOWDARK.settings.paperChatApplyToCharacterSheets.hint",
      scope: "world",
      config: true,
      type: Boolean,
      default: false,
      onChange: refreshPaperChat
    });

    registerSetting("paperChatEditorCss", {
      name: "MK_SHADOWDARK.settings.paperChatEditorCss.name",
      hint: "MK_SHADOWDARK.settings.paperChatEditorCss.hint",
      scope: "world",
      config: true,
      type: String,
      default: "",
      onChange: value => {
        globalThis.MKShadowdarkChatStyleEditor?.applyCss?.(value);
      }
    });

    /* -------------------- */
    /* Auto Damage          */
    /* -------------------- */

    registerSetting("autoDamageEnabled", {
      name: "MK_SHADOWDARK.settings.autoDamageEnabled.name",
      hint: "MK_SHADOWDARK.settings.autoDamageEnabled.hint",
      scope: "world",
      config: true,
      type: Boolean,
      default: true
    });

    registerSetting("damageTraitsEnabled", {
      name: "MK_SHADOWDARK.settings.damageTraitsEnabled.name",
      hint: "MK_SHADOWDARK.settings.damageTraitsEnabled.hint",
      scope: "world",
      config: true,
      type: Boolean,
      default: true
    });

    registerSetting("autoDamageGMOnly", {
      name: "MK_SHADOWDARK.settings.autoDamageGMOnly.name",
      hint: "MK_SHADOWDARK.settings.autoDamageGMOnly.hint",
      scope: "world",
      config: true,
      type: Boolean,
      default: true
    });

    registerSetting("autoDamageShakeTokens", {
      name: "MK_SHADOWDARK.settings.autoDamageShakeTokens.name",
      hint: "MK_SHADOWDARK.settings.autoDamageShakeTokens.hint",
      scope: "world",
      config: true,
      type: Boolean,
      default: true
    });

    registerSetting("autoDamageDelayMs", {
      name: "MK_SHADOWDARK.settings.autoDamageDelayMs.name",
      hint: "MK_SHADOWDARK.settings.autoDamageDelayMs.hint",
      scope: "world",
      config: true,
      type: Number,
      default: 400,
      range: {
        min: 0,
        max: 5000,
        step: 50
      }
    });

    registerSetting("sunderingDecisionSeconds", {
      name: "MK_SHADOWDARK.sundering.durationName",
      hint: "MK_SHADOWDARK.sundering.durationHint",
      scope: "world",
      config: true,
      type: Number,
      default: 10,
      range: { min: 10, max: 120, step: 1 }
    });

    registerSetting("autoDamageDebug", {
      name: "MK_SHADOWDARK.settings.autoDamageDebug.name",
      hint: "MK_SHADOWDARK.settings.autoDamageDebug.hint",
      scope: "world",
      config: true,
      type: Boolean,
      default: false
    });

    /* -------------------- */
    /* Canvas overlays      */
    /* -------------------- */

    registerSetting("isometricBoardOpacity", {
      name: "MK_SHADOWDARK.isometricBoard.opacityName",
      hint: "MK_SHADOWDARK.isometricBoard.opacityHint",
      scope: "client",
      config: false,
      type: Number,
      default: 20,
      range: { min: 0, max: 100, step: 1 },
      onChange: value => {
        void globalThis.game?.modules?.get?.(MODULE_ID)?.api?.isometricBoard?.setOpacity(value, { persist: false });
      }
    });

    registerSetting("tokenShadowsEnabled", {
      name: "MK_SHADOWDARK.settings.tokenShadowsEnabled.name",
      hint: "MK_SHADOWDARK.settings.tokenShadowsEnabled.hint",
      scope: "world",
      config: true,
      type: Boolean,
      default: true,
      onChange: refreshTokenShadowsNow
    });

    registerSetting("tokenShadowWidthFactor", {
      name: "MK_SHADOWDARK.settings.tokenShadowWidthFactor.name",
      hint: "MK_SHADOWDARK.settings.tokenShadowWidthFactor.hint",
      scope: "world",
      config: true,
      type: Number,
      default: 0.75,
      range: {
        min: 0.1,
        max: 2,
        step: 0.05
      },
      onChange: refreshTokenShadowsNow
    });

    registerSetting("tokenShadowHeightGridFactor", {
      name: "MK_SHADOWDARK.settings.tokenShadowHeightGridFactor.name",
      hint: "MK_SHADOWDARK.settings.tokenShadowHeightGridFactor.hint",
      scope: "world",
      config: true,
      type: Number,
      default: 0.12,
      range: {
        min: 0.01,
        max: 1,
        step: 0.01
      },
      onChange: refreshTokenShadowsNow
    });

    registerSetting("tokenShadowOffsetYFactor", {
      name: "MK_SHADOWDARK.settings.tokenShadowOffsetYFactor.name",
      hint: "MK_SHADOWDARK.settings.tokenShadowOffsetYFactor.hint",
      scope: "world",
      config: true,
      type: Number,
      default: 1.1,
      range: {
        min: -1,
        max: 2,
        step: 0.05
      },
      onChange: refreshTokenShadowsNow
    });

    registerSetting("tokenShadowAlpha", {
      name: "MK_SHADOWDARK.settings.tokenShadowAlpha.name",
      hint: "MK_SHADOWDARK.settings.tokenShadowAlpha.hint",
      scope: "world",
      config: true,
      type: Number,
      default: 0.55,
      range: {
        min: 0,
        max: 1,
        step: 0.05
      },
      onChange: refreshTokenShadowsNow
    });

    registerSetting("tokenShadowBlur", {
      name: "MK_SHADOWDARK.settings.tokenShadowBlur.name",
      hint: "MK_SHADOWDARK.settings.tokenShadowBlur.hint",
      scope: "world",
      config: true,
      type: Number,
      default: 5,
      range: {
        min: 0,
        max: 40,
        step: 1
      },
      onChange: refreshTokenShadowsNow
    });

    registerSetting("tokenShadowBlurQuality", {
      name: "MK_SHADOWDARK.settings.tokenShadowBlurQuality.name",
      hint: "MK_SHADOWDARK.settings.tokenShadowBlurQuality.hint",
      scope: "world",
      config: true,
      type: Number,
      default: 2,
      range: {
        min: 1,
        max: 4,
        step: 1
      },
      onChange: refreshTokenShadowsNow
    });

    /* -------------------- */
    /* Death Timer          */
    /* -------------------- */

    registerSetting("deathTimerEnabled", {
      name: "MK_SHADOWDARK.settings.deathTimerEnabled.name",
      hint: "MK_SHADOWDARK.deathTimer.portraitHint",
      scope: "world",
      config: true,
      type: Boolean,
      default: true,
      onChange: refreshOpenActorSheets
    });

    registerSetting("deathTimerIcon", {
      name: "MK_SHADOWDARK.settings.deathTimerIcon.name",
      hint: "MK_SHADOWDARK.deathTimer.iconHint",
      scope: "world",
      config: true,
      type: String,
      default: "fa-solid fa-skull",
      onChange: refreshOpenActorSheets
    });

    registerSetting("deathTimerDebug", {
      name: "MK_SHADOWDARK.settings.deathTimerDebug.name",
      hint: "MK_SHADOWDARK.settings.deathTimerDebug.hint",
      scope: "world",
      config: true,
      type: Boolean,
      default: false
    });

    /* -------------------- */
    /* Editable Quantity    */
    /* -------------------- */

    registerSetting("editableQtyEnabled", {
      name: "MK_SHADOWDARK.settings.editableQtyEnabled.name",
      hint: "MK_SHADOWDARK.settings.editableQtyEnabled.hint",
      scope: "world",
      config: true,
      type: Boolean,
      default: true,
      onChange: refreshOpenActorSheets
    });

    /* -------------------- */
    /* Quickdraw            */
    /* -------------------- */

    registerSetting("quickdrawEnabled", {
      name: "MK_SHADOWDARK.settings.quickdrawEnabled.name",
      hint: "MK_SHADOWDARK.settings.quickdrawEnabled.hint",
      scope: "world",
      config: true,
      type: Boolean,
      default: true,
      onChange: refreshOpenActorSheets
    });

    registerSetting("quickdrawIconEnabled", {
      name: "MK_SHADOWDARK.settings.quickdrawIconEnabled.name",
      hint: "MK_SHADOWDARK.settings.quickdrawIconEnabled.hint",
      scope: "world",
      config: true,
      type: Boolean,
      default: true,
      onChange: refreshOpenActorSheets
    });

    registerSetting("quickdrawAutoSort", {
      name: "MK_SHADOWDARK.settings.quickdrawAutoSort.name",
      hint: "MK_SHADOWDARK.settings.quickdrawAutoSort.hint",
      scope: "world",
      config: true,
      type: Boolean,
      default: true,
      onChange: refreshOpenActorSheets
    });

    registerSetting("quickdrawLimit", {
      name: "MK_SHADOWDARK.settings.quickdrawLimit.name",
      hint: "MK_SHADOWDARK.settings.quickdrawLimit.hint",
      scope: "world",
      config: true,
      type: String,
      default: "3",
      onChange: refreshOpenActorSheets
    });

    registerSetting("debug", {
      name: "MK_SHADOWDARK.settings.debug.name",
      hint: "MK_SHADOWDARK.settings.debug.hint",
      scope: "world",
      config: true,
      type: Boolean,
      default: false
    });

    /* -------------------- */
    /* Focus Tracker        */
    /* -------------------- */

    /* Targeting and Spell Automation */

    registerSetting("targetingAssistantEnabled", {
      name: "MK_SHADOWDARK.settings.targetingAssistantEnabled.name",
      hint: "MK_SHADOWDARK.settings.targetingAssistantEnabled.hint",
      scope: "world",
      config: true,
      type: Boolean,
      default: true
    });

    registerSetting("targetedSpellDcEnabled", {
      name: "MK_SHADOWDARK.settings.targetedSpellDcEnabled.name",
      hint: "MK_SHADOWDARK.settings.targetedSpellDcEnabled.hint",
      scope: "world",
      config: true,
      type: Boolean,
      default: true
    });

    registerSetting("spellEffectsEnabled", {
      name: "MK_SHADOWDARK.settings.spellEffectsEnabled.name",
      hint: "MK_SHADOWDARK.settings.spellEffectsEnabled.hint",
      scope: "world",
      config: true,
      type: Boolean,
      default: true
    });

    /* Utility Runtimes */

    registerSetting("chatReportingEnabled", {
      name: "MK_SHADOWDARK.settings.chatReportingEnabled.name",
      hint: "MK_SHADOWDARK.settings.chatReportingEnabled.hint",
      scope: "world",
      config: true,
      type: Boolean,
      default: true
    });

    registerSetting("torchAttackEnabled", {
      name: "MK_SHADOWDARK.settings.torchAttackEnabled.name",
      hint: "MK_SHADOWDARK.settings.torchAttackEnabled.hint",
      scope: "world",
      config: true,
      type: Boolean,
      default: true
    });

    registerSetting("automatedAnimationsCompatibilityEnabled", {
      name: "MK_SHADOWDARK.settings.automatedAnimationsCompatibilityEnabled.name",
      hint: "MK_SHADOWDARK.settings.automatedAnimationsCompatibilityEnabled.hint",
      scope: "world",
      config: true,
      type: Boolean,
      default: true
    });

    registerSetting("focusTrackerEnabled", {
      name: "MK_SHADOWDARK.settings.focusTrackerEnabled.name",
      hint: "MK_SHADOWDARK.settings.focusTrackerEnabled.hint",
      scope: "world",
      config: true,
      type: Boolean,
      default: true,
      onChange: refreshFocusTrackerUi
    });

    registerSetting("focusTrackerTurnReminders", {
      name: "MK_SHADOWDARK.settings.focusTrackerTurnReminders.name",
      hint: "MK_SHADOWDARK.settings.focusTrackerTurnReminders.hint",
      scope: "world",
      config: true,
      type: Boolean,
      default: true
    });

    registerSetting("focusTrackerDamagePrompts", {
      name: "MK_SHADOWDARK.settings.focusTrackerDamagePrompts.name",
      hint: "MK_SHADOWDARK.settings.focusTrackerDamagePrompts.hint",
      scope: "world",
      config: true,
      type: Boolean,
      default: true
    });

    registerSetting("focusTrackerSummaryBar", {
      name: "MK_SHADOWDARK.settings.focusTrackerSummaryBar.name",
      hint: "MK_SHADOWDARK.settings.focusTrackerSummaryBar.hint",
      scope: "client",
      config: true,
      type: Boolean,
      default: true,
      onChange: refreshFocusTrackerUi
    });

    registerSetting("focusTrackerTokenHud", {
      name: "MK_SHADOWDARK.settings.focusTrackerTokenHud.name",
      hint: "MK_SHADOWDARK.settings.focusTrackerTokenHud.hint",
      scope: "world",
      config: true,
      type: Boolean,
      default: true,
      onChange: refreshFocusTrackerUi
    });

    registerSetting("focusTrackerDefaultCapacity", {
      name: "MK_SHADOWDARK.settings.focusTrackerDefaultCapacity.name",
      hint: "MK_SHADOWDARK.settings.focusTrackerDefaultCapacity.hint",
      scope: "world",
      config: true,
      type: Number,
      default: 1,
      range: { min: 1, max: 4, step: 1 },
      onChange: refreshFocusTrackerUi
    });

    registerSetting("focusTrackerDebug", {
      name: "MK_SHADOWDARK.settings.focusTrackerDebug.name",
      hint: "MK_SHADOWDARK.settings.focusTrackerDebug.hint",
      scope: "world",
      config: true,
      type: Boolean,
      default: false
    });

    /* -------------------- */
    /* Character Sheet      */
    /* -------------------- */

    registerSetting("characterSheetTweaksEnabled", {
      name: "MK_SHADOWDARK.settings.characterSheetTweaksEnabled.name",
      hint: "MK_SHADOWDARK.settings.characterSheetTweaksEnabled.hint",
      scope: "world",
      config: true,
      type: Boolean,
      default: true,
      onChange: refreshOpenActorSheets
    });

    registerSetting("attackWeaponPropertiesEnabled", {
      name: "MK_SHADOWDARK.settings.attackWeaponPropertiesEnabled.name",
      hint: "MK_SHADOWDARK.settings.attackWeaponPropertiesEnabled.hint",
      scope: "world",
      config: true,
      type: Boolean,
      default: true,
      onChange: refreshOpenActorSheets
    });

    registerSetting("characterSheetTweaksSummaryBar", {
      name: "MK_SHADOWDARK.settings.characterSheetTweaksSummaryBar.name",
      hint: "MK_SHADOWDARK.settings.characterSheetTweaksSummaryBar.hint",
      scope: "world",
      config: true,
      type: Boolean,
      default: true,
      onChange: refreshOpenActorSheets
    });

    registerSetting("characterSheetTweaksBarElements", {
      name: "MK_SHADOWDARK.settings.characterSheetTweaksBarElements.name",
      hint: "MK_SHADOWDARK.summaryBar.elementsHint",
      scope: "world",
      config: true,
      type: String,
      default: "HP, LUCK, REST,|,STR,DEX,CON,INT,WIS,CHA, SLOTS",
      onChange: refreshOpenActorSheets
    });

    registerSetting("characterSheetTweaksRestMode", {
      name: "MK_SHADOWDARK.settings.characterSheetTweaksRestMode.name",
      hint: "MK_SHADOWDARK.settings.characterSheetTweaksRestMode.hint",
      scope: "world",
      config: true,
      type: String,
      default: "normal",
      choices: {
        normal: "MK_SHADOWDARK.settings.characterSheetTweaksRestMode.choices.normal",
        grinder: "MK_SHADOWDARK.settings.characterSheetTweaksRestMode.choices.grinder"
      },
      onChange: refreshOpenActorSheets
    });

    registerSetting("characterSheetTweaksHighlightEquipped", {
      name: "MK_SHADOWDARK.settings.characterSheetTweaksHighlightEquipped.name",
      hint: "MK_SHADOWDARK.settings.characterSheetTweaksHighlightEquipped.hint",
      scope: "world",
      config: true,
      type: Boolean,
      default: true,
      onChange: refreshOpenActorSheets
    });

    registerSetting("sheetStyleEditorEnabled", {
      name: "MK_SHADOWDARK.settings.sheetStyleEditorEnabled.name",
      hint: "MK_SHADOWDARK.settings.sheetStyleEditorEnabled.hint",
      scope: "world",
      config: true,
      type: Boolean,
      default: true,
      onChange: refreshOpenActorSheets
    });

    registerSetting("sheetStyleEditorCss", {
      name: "MK_SHADOWDARK.settings.sheetStyleEditorCss.name",
      hint: "MK_SHADOWDARK.settings.sheetStyleEditorCss.hint",
      scope: "world",
      config: true,
      type: String,
      default: "",
      onChange: value => {
        globalThis.MKShadowdarkSheetStyleEditor?.applyCss?.(value);
      }
    });

    registerSetting("sheetStyleEditorTypographyMigrated", {
      name: "MK_SHADOWDARK.settings.sheetStyleEditorTypographyMigrated.name",
      hint: "MK_SHADOWDARK.settings.sheetStyleEditorTypographyMigrated.hint",
      scope: "world",
      config: false,
      type: Boolean,
      default: false
    });

    registerSetting("sheetStyleEditorMkPrefixMigrated", {
      name: "MK_SHADOWDARK.settings.sheetStyleEditorMkPrefixMigrated.name",
      hint: "MK_SHADOWDARK.settings.sheetStyleEditorMkPrefixMigrated.hint",
      scope: "world",
      config: false,
      type: Boolean,
      default: false
    });

    registerSetting("sheetStyleEditorCharacterSheetCssFixed", {
      name: "MK_SHADOWDARK.settings.sheetStyleEditorCharacterSheetCssFixed.name",
      hint: "MK_SHADOWDARK.settings.sheetStyleEditorCharacterSheetCssFixed.hint",
      scope: "world",
      config: false,
      type: Boolean,
      default: false
    });

    registerSetting("characterSheetTweaksFontScale", {
      name: "MK_SHADOWDARK.settings.characterSheetTweaksFontScale.name",
      hint: "MK_SHADOWDARK.settings.characterSheetTweaksFontScale.hint",
      scope: "world",
      config: true,
      type: Number,
      default: 120,
      range: {
        min: 80,
        max: 130,
        step: 5
      },
      onChange: refreshOpenActorSheets
    });

    registerSetting("characterSheetTweaksBarValueFontSize", {
      name: "MK_SHADOWDARK.settings.characterSheetTweaksBarValueFontSize.name",
      hint: "MK_SHADOWDARK.settings.characterSheetTweaksBarValueFontSize.hint",
      scope: "world",
      config: true,
      type: Number,
      default: 13,
      range: {
        min: 8,
        max: 24,
        step: 1
      },
      onChange: refreshOpenActorSheets
    });

    registerSetting("characterSheetTweaksBarButtonRadius", {
      name: "MK_SHADOWDARK.settings.characterSheetTweaksBarButtonRadius.name",
      hint: "MK_SHADOWDARK.settings.characterSheetTweaksBarButtonRadius.hint",
      scope: "world",
      config: true,
      type: Number,
      default: 8,
      range: {
        min: 0,
        max: 20,
        step: 1,
      },
      onChange: refreshOpenActorSheets
    });

    registerSetting("characterSheetTweaksBarButtonScale", {
      name: "MK_SHADOWDARK.settings.characterSheetTweaksBarButtonScale.name",
      hint: "MK_SHADOWDARK.settings.characterSheetTweaksBarButtonScale.hint",
      scope: "world",
      config: true,
      type: Number,
      default: 100,
      range: {
        min: 70,
        max: 140,
        step: 5
      },
      onChange: refreshOpenActorSheets
    });

    registerSetting("summaryBarDebug", {
      name: "MK_SHADOWDARK.settings.summaryBarDebug.name",
      hint: "MK_SHADOWDARK.settings.summaryBarDebug.hint",
      scope: "world",
      config: true,
      type: Boolean,
      default: false
    });

    registerSetting("characterSheetTweaksHeaderBackgroundImage", {
      name: "MK_SHADOWDARK.settings.characterSheetTweaksHeaderBackgroundImage.name",
      hint: "MK_SHADOWDARK.settings.characterSheetTweaksHeaderBackgroundImage.hint",
      scope: "world",
      config: true,
      type: String,
      default: "",
      filePicker: "image",
      onChange: () => {
        globalThis.MKShadowdarkSheetStyleEditor?.syncCharacterSheetSettings?.();
        refreshOpenActorSheets();
      }
    });

    registerSetting("characterSheetTweaksBustPortrait", {
      name: "MK_SHADOWDARK.settings.characterSheetTweaksBustPortrait.name",
      hint: "MK_SHADOWDARK.settings.characterSheetTweaksBustPortrait.hint",
      scope: "world",
      config: true,
      type: Boolean,
      default: false,
      onChange: refreshOpenActorSheets
    });

    registerSetting("characterSheetTweaksDebug", {
      name: "MK_SHADOWDARK.settings.characterSheetTweaksDebug.name",
      hint: "MK_SHADOWDARK.settings.characterSheetTweaksDebug.hint",
      scope: "world",
      config: true,
      type: Boolean,
      default: false
    });

    /* -------------------- */
    /* Equipment Hands      */
    /* -------------------- */

    registerSetting("equipmentHandsEnabled", {
      name: "MK_SHADOWDARK.settings.equipmentHandsEnabled.name",
      hint: "MK_SHADOWDARK.settings.equipmentHandsEnabled.hint",
      scope: "world",
      config: true,
      type: Boolean,
      default: true
    });

    registerSetting("equipmentHandsMode", {
      name: "MK_SHADOWDARK.settings.equipmentHandsMode.name",
      hint: "MK_SHADOWDARK.settings.equipmentHandsMode.hint",
      scope: "world",
      config: true,
      type: String,
      default: "warn",
      choices: {
        warn: "MK_SHADOWDARK.settings.equipmentHandsMode.choices.warn",
        block: "MK_SHADOWDARK.settings.equipmentHandsMode.choices.block"
      }
    });

    registerSetting("equipmentHandsMaxHands", {
      name: "MK_SHADOWDARK.settings.equipmentHandsMaxHands.name",
      hint: "MK_SHADOWDARK.settings.equipmentHandsMaxHands.hint",
      scope: "world",
      config: true,
      type: Number,
      default: 2,
      range: {
        min: 1,
        max: 6,
        step: 1
      }
    });

    registerSetting("equipmentHandsAllowDualWield", {
      name: "MK_SHADOWDARK.settings.equipmentHandsAllowDualWield.name",
      hint: "MK_SHADOWDARK.settings.equipmentHandsAllowDualWield.hint",
      scope: "world",
      config: true,
      type: Boolean,
      default: true
    });

    registerSetting("equipmentHandsIgnoreStashed", {
      name: "MK_SHADOWDARK.settings.equipmentHandsIgnoreStashed.name",
      hint: "MK_SHADOWDARK.settings.equipmentHandsIgnoreStashed.hint",
      scope: "world",
      config: true,
      type: Boolean,
      default: true
    });

    registerSetting("equipmentHandsDebug", {
      name: "MK_SHADOWDARK.settings.equipmentHandsDebug.name",
      hint: "MK_SHADOWDARK.settings.equipmentHandsDebug.hint",
      scope: "world",
      config: true,
      type: Boolean,
      default: false
    });

    /* -------------------- */
    /* Token Equipment      */
    /* -------------------- */

    registerSetting("tokenEquipmentEnabled", {
      name: "MK_SHADOWDARK.settings.tokenEquipmentEnabled.name",
      hint: "MK_SHADOWDARK.settings.tokenEquipmentEnabled.hint",
      scope: "world",
      config: true,
      type: Boolean,
      default: true,
      onChange: refreshTokenEquipmentUi
    });

    registerSetting("tokenEquipmentVisibility", {
      name: "MK_SHADOWDARK.settings.tokenEquipmentVisibility.name",
      hint: "MK_SHADOWDARK.settings.tokenEquipmentVisibility.hint",
      scope: "world",
      config: true,
      type: String,
      default: "everyone",
      choices: {
        everyone: "MK_SHADOWDARK.settings.tokenEquipmentVisibility.choices.everyone",
        owner: "MK_SHADOWDARK.settings.tokenEquipmentVisibility.choices.owner",
        gm: "MK_SHADOWDARK.settings.tokenEquipmentVisibility.choices.gm"
      },
      onChange: refreshTokenEquipmentUi
    });

    registerSetting("tokenEquipmentClickAction", {
      name: "MK_SHADOWDARK.settings.tokenEquipmentClickAction.name",
      hint: "MK_SHADOWDARK.settings.tokenEquipmentClickAction.hint",
      scope: "world",
      config: true,
      type: String,
      default: "open",
      choices: {
        open: "MK_SHADOWDARK.settings.tokenEquipmentClickAction.choices.open",
        use: "MK_SHADOWDARK.settings.tokenEquipmentClickAction.choices.use",
        none: "MK_SHADOWDARK.settings.tokenEquipmentClickAction.choices.none"
      }
    });

    registerSetting("tokenEquipmentShowQuickdraw", {
      name: "MK_SHADOWDARK.settings.tokenEquipmentShowQuickdraw.name",
      hint: "MK_SHADOWDARK.settings.tokenEquipmentShowQuickdraw.hint",
      scope: "world",
      config: true,
      type: Boolean,
      default: true,
      onChange: refreshTokenEquipmentUi
    });

    registerSetting("tokenEquipmentBorderEnabled", {
      name: "MK_SHADOWDARK.settings.tokenEquipmentBorderEnabled.name",
      hint: "MK_SHADOWDARK.settings.tokenEquipmentBorderEnabled.hint",
      scope: "world",
      config: true,
      type: Boolean,
      default: true,
      onChange: refreshTokenEquipmentUi
    });

    registerSetting("tokenEquipmentBorderWidth", {
      name: "MK_SHADOWDARK.settings.tokenEquipmentBorderWidth.name",
      hint: "MK_SHADOWDARK.settings.tokenEquipmentBorderWidth.hint",
      scope: "world",
      config: true,
      type: Number,
      default: 0.055,
      range: {
        min: 0.01,
        max: 0.15,
        step: 0.005
      },
      onChange: refreshTokenEquipmentUi
    });

    registerSetting("tokenEquipmentHeldBorderColor", {
      name: "MK_SHADOWDARK.settings.tokenEquipmentHeldBorderColor.name",
      hint: "MK_SHADOWDARK.settings.tokenEquipmentHeldBorderColor.hint",
      scope: "world",
      config: true,
      type: String,
      default: "#f1dfaa",
      onChange: refreshTokenEquipmentUi
    });

    registerSetting("tokenEquipmentQuickdrawBorderColor", {
      name: "MK_SHADOWDARK.settings.tokenEquipmentQuickdrawBorderColor.name",
      hint: "MK_SHADOWDARK.settings.tokenEquipmentQuickdrawBorderColor.hint",
      scope: "world",
      config: true,
      type: String,
      default: "#d9bd70",
      onChange: refreshTokenEquipmentUi
    });

    registerSetting("tokenEquipmentHeldScale", {
      name: "MK_SHADOWDARK.settings.tokenEquipmentHeldScale.name",
      hint: "MK_SHADOWDARK.settings.tokenEquipmentHeldScale.hint",
      scope: "world",
      config: true,
      type: Number,
      default: 0.38,
      range: {
        min: 0.15,
        max: 0.8,
        step: 0.01
      },
      onChange: refreshTokenEquipmentUi
    });

    registerSetting("tokenEquipmentHeldOpacity", {
      name: "MK_SHADOWDARK.settings.tokenEquipmentHeldOpacity.name",
      hint: "MK_SHADOWDARK.settings.tokenEquipmentHeldOpacity.hint",
      scope: "world",
      config: true,
      type: Number,
      default: 1,
      range: {
        min: 0.1,
        max: 1,
        step: 0.05
      },
      onChange: refreshTokenEquipmentUi
    });

    registerSetting("tokenEquipmentHeldAnchor", {
      name: "MK_SHADOWDARK.settings.tokenEquipmentHeldAnchor.name",
      hint: "MK_SHADOWDARK.settings.tokenEquipmentHeldAnchor.hint",
      scope: "world",
      config: true,
      type: String,
      default: "center",
      choices: {
        top: "MK_SHADOWDARK.settings.tokenEquipmentHeldAnchor.choices.top",
        center: "MK_SHADOWDARK.settings.tokenEquipmentHeldAnchor.choices.center",
        bottom: "MK_SHADOWDARK.settings.tokenEquipmentHeldAnchor.choices.bottom"
      },
      onChange: refreshTokenEquipmentUi
    });

    registerSetting("tokenEquipmentHeldOffsetX", {
      name: "MK_SHADOWDARK.settings.tokenEquipmentHeldOffsetX.name",
      hint: "MK_SHADOWDARK.settings.tokenEquipmentHeldOffsetX.hint",
      scope: "world",
      config: true,
      type: Number,
      default: 0,
      range: {
        min: -2,
        max: 2,
        step: 0.05
      },
      onChange: refreshTokenEquipmentUi
    });

    registerSetting("tokenEquipmentHeldOffsetY", {
      name: "MK_SHADOWDARK.settings.tokenEquipmentHeldOffsetY.name",
      hint: "MK_SHADOWDARK.settings.tokenEquipmentHeldOffsetY.hint",
      scope: "world",
      config: true,
      type: Number,
      default: 0,
      range: {
        min: -2,
        max: 2,
        step: 0.05
      },
      onChange: refreshTokenEquipmentUi
    });

    registerSetting("tokenEquipmentQuickdrawScale", {
      name: "MK_SHADOWDARK.settings.tokenEquipmentQuickdrawScale.name",
      hint: "MK_SHADOWDARK.settings.tokenEquipmentQuickdrawScale.hint",
      scope: "world",
      config: true,
      type: Number,
      default: 0.22,
      range: {
        min: 0.1,
        max: 0.55,
        step: 0.01
      },
      onChange: refreshTokenEquipmentUi
    });

    registerSetting("tokenEquipmentQuickdrawOpacity", {
      name: "MK_SHADOWDARK.settings.tokenEquipmentQuickdrawOpacity.name",
      hint: "MK_SHADOWDARK.settings.tokenEquipmentQuickdrawOpacity.hint",
      scope: "world",
      config: true,
      type: Number,
      default: 1,
      range: {
        min: 0.1,
        max: 1,
        step: 0.05
      },
      onChange: refreshTokenEquipmentUi
    });

    registerSetting("tokenEquipmentQuickdrawPadding", {
      name: "MK_SHADOWDARK.settings.tokenEquipmentQuickdrawPadding.name",
      hint: "MK_SHADOWDARK.settings.tokenEquipmentQuickdrawPadding.hint",
      scope: "world",
      config: true,
      type: Number,
      default: 0.1,
      range: {
        min: 0,
        max: 1.5,
        step: 0.05
      },
      onChange: refreshTokenEquipmentUi
    });

    registerSetting("tokenEquipmentQuickdrawAnchor", {
      name: "MK_SHADOWDARK.settings.tokenEquipmentQuickdrawAnchor.name",
      hint: "MK_SHADOWDARK.settings.tokenEquipmentQuickdrawAnchor.hint",
      scope: "world",
      config: true,
      type: String,
      default: "bottom",
      choices: {
        top: "MK_SHADOWDARK.settings.tokenEquipmentQuickdrawAnchor.choices.top",
        bottom: "MK_SHADOWDARK.settings.tokenEquipmentQuickdrawAnchor.choices.bottom",
        left: "MK_SHADOWDARK.settings.tokenEquipmentQuickdrawAnchor.choices.left",
        right: "MK_SHADOWDARK.settings.tokenEquipmentQuickdrawAnchor.choices.right"
      },
      onChange: refreshTokenEquipmentUi
    });

    registerSetting("tokenEquipmentQuickdrawOffsetX", {
      name: "MK_SHADOWDARK.settings.tokenEquipmentQuickdrawOffsetX.name",
      hint: "MK_SHADOWDARK.settings.tokenEquipmentQuickdrawOffsetX.hint",
      scope: "world",
      config: true,
      type: Number,
      default: 0,
      range: {
        min: -2,
        max: 2,
        step: 0.05
      },
      onChange: refreshTokenEquipmentUi
    });

    registerSetting("tokenEquipmentQuickdrawOffsetY", {
      name: "MK_SHADOWDARK.settings.tokenEquipmentQuickdrawOffsetY.name",
      hint: "MK_SHADOWDARK.settings.tokenEquipmentQuickdrawOffsetY.hint",
      scope: "world",
      config: true,
      type: Number,
      default: 0.08,
      range: {
        min: -2,
        max: 2,
        step: 0.05
      },
      onChange: refreshTokenEquipmentUi
    });

    registerSetting("tokenEquipmentDebug", {
      name: "MK_SHADOWDARK.settings.tokenEquipmentDebug.name",
      hint: "MK_SHADOWDARK.settings.tokenEquipmentDebug.hint",
      scope: "world",
      config: true,
      type: Boolean,
      default: false
    });

    /* -------------------- */
    /* Group Sheet          */
    /* -------------------- */

    registerSetting("enableGroupActors", {
      name: "MK_SHADOWDARK.settings.enableGroupActors.name",
      hint: "MK_SHADOWDARK.settings.enableGroupActors.hint",
      scope: "world",
      config: true,
      type: Boolean,
      default: true
    });

    registerSetting("groupEncountersEnabled", {
      name: "MK_SHADOWDARK.settings.groupEncountersEnabled.name",
      hint: "MK_SHADOWDARK.settings.groupEncountersEnabled.hint",
      scope: "world",
      config: true,
      type: Boolean,
      default: true
    });

    for (const [key, sheet] of [["groupSheetTheme", "group"], ["boatSheetTheme", "boat"], ["bastionSheetTheme", "bastion"]]) {
      registerSetting(key, {
        name: `MK_SHADOWDARK.sheetTheme.${sheet}Name`,
        hint: `MK_SHADOWDARK.sheetTheme.${sheet}Hint`,
        scope: "client",
        config: true,
        type: String,
        choices: {
          dark: "MK_SHADOWDARK.sheetTheme.dark",
          light: "MK_SHADOWDARK.sheetTheme.light"
        },
        default: "dark",
        onChange: refreshOpenActorSheets
      });
    }

    registerSetting("groupSheetAssignedTokenSize", {
      name: "MK_SHADOWDARK.settings.groupSheetAssignedTokenSize.name",
      hint: "MK_SHADOWDARK.settings.groupSheetAssignedTokenSize.hint",
      scope: "world",
      config: true,
      type: Number,
      default: 28,
      range: {
        min: 20,
        max: 64,
        step: 1
      },
      onChange: refreshOpenActorSheets
    });

    registerSetting("groupSheetMemberPortraitSize", {
      name: "MK_SHADOWDARK.settings.groupSheetMemberPortraitSize.name",
      hint: "MK_SHADOWDARK.settings.groupSheetMemberPortraitSize.hint",
      scope: "world",
      config: true,
      type: Number,
      default: 176,
      range: {
        min: 96,
        max: 260,
        step: 1
      },
      onChange: refreshOpenActorSheets
    });

    registerSetting("groupSheetActivityColumns", {
      name: "MK_SHADOWDARK.settings.groupSheetActivityColumns.name",
      hint: "MK_SHADOWDARK.settings.groupSheetActivityColumns.hint",
      scope: "world",
      config: true,
      type: Number,
      default: 4,
      range: {
        min: 1,
        max: 6,
        step: 1
      },
      onChange: refreshOpenActorSheets
    });

    registerSetting("groupSheetCampingFoodKeywords", {
      name: "MK_SHADOWDARK.settings.groupSheetCampingFoodKeywords.name",
      hint: "MK_SHADOWDARK.settings.groupSheetCampingFoodKeywords.hint",
      scope: "world",
      config: true,
      type: String,
      default: "ration,rations,food",
      onChange: refreshOpenActorSheets
    });

    registerSetting("groupSheetCampingTorchKeywords", {
      name: "MK_SHADOWDARK.settings.groupSheetCampingTorchKeywords.name",
      hint: "MK_SHADOWDARK.settings.groupSheetCampingTorchKeywords.hint",
      scope: "world",
      config: true,
      type: String,
      default: "torch,torches",
      onChange: refreshOpenActorSheets
    });

    registerSetting("groupSheetTabBackgroundTraveling", {
      name: "MK_SHADOWDARK.settings.groupSheetTabBackgroundTraveling.name",
      hint: "MK_SHADOWDARK.settings.groupSheetTabBackgroundTraveling.hint",
      scope: "world",
      config: true,
      type: String,
      default: "",
      filePicker: "image",
      onChange: refreshOpenActorSheets
    });

    registerSetting("groupSheetTabBackgroundCamping", {
      name: "MK_SHADOWDARK.settings.groupSheetTabBackgroundCamping.name",
      hint: "MK_SHADOWDARK.settings.groupSheetTabBackgroundCamping.hint",
      scope: "world",
      config: true,
      type: String,
      default: "",
      filePicker: "image",
      onChange: refreshOpenActorSheets
    });

    registerSetting("groupSheetTabBackgroundInventory", {
      name: "MK_SHADOWDARK.settings.groupSheetTabBackgroundInventory.name",
      hint: "MK_SHADOWDARK.settings.groupSheetTabBackgroundInventory.hint",
      scope: "world",
      config: true,
      type: String,
      default: "",
      filePicker: "image",
      onChange: refreshOpenActorSheets
    });

    registerSetting("groupSheetTabBackgroundHirelings", {
      name: "MK_SHADOWDARK.settings.groupSheetTabBackgroundHirelings.name",
      hint: "MK_SHADOWDARK.settings.groupSheetTabBackgroundHirelings.hint",
      scope: "world",
      config: true,
      type: String,
      default: "",
      filePicker: "image",
      onChange: refreshOpenActorSheets
    });

    registerSetting("groupSheetTabBackgroundMounts", {
      name: "MK_SHADOWDARK.settings.groupSheetTabBackgroundMounts.name",
      hint: "MK_SHADOWDARK.settings.groupSheetTabBackgroundMounts.hint",
      scope: "world",
      config: true,
      type: String,
      default: "",
      filePicker: "image",
      onChange: refreshOpenActorSheets
    });

    registerSetting("groupSheetTravelProgressDurationMs", {
      name: "MK_SHADOWDARK.settings.groupSheetTravelProgressDurationMs.name",
      hint: "MK_SHADOWDARK.settings.groupSheetTravelProgressDurationMs.hint",
      scope: "world",
      config: true,
      type: Number,
      default: 8000,
      range: {
        min: 1000,
        max: 60000,
        step: 500
      }
    });

    registerSetting("groupSheetWeatherTemperatureTable", {
      name: "MK_SHADOWDARK.settings.groupSheetWeatherTemperatureTable.name",
      hint: "MK_SHADOWDARK.settings.groupSheetWeatherTemperatureTable.hint",
      scope: "world",
      config: true,
      type: String,
      default: "",
      choices: weatherRollTableChoices
    });

    registerSetting("groupSheetWeatherWindSpeedTable", {
      name: "MK_SHADOWDARK.settings.groupSheetWeatherWindSpeedTable.name",
      hint: "MK_SHADOWDARK.settings.groupSheetWeatherWindSpeedTable.hint",
      scope: "world",
      config: true,
      type: String,
      default: "",
      choices: weatherRollTableChoices
    });

    registerFeatureMenus();
    const supportReport = getSupportReportMenuDefinition();
    if (supportReport) game.settings.registerMenu(MODULE_ID, "supportReport", supportReport);
  });
})();
