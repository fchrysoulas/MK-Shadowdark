import "./compatibility/active-effect-class-values.js";
import "./compatibility/item-piles-sheets.js";
import { installCharacterSheetIntegration } from "./libs/character-sheet-integration.js";
import { installGmToolsIntegration } from "./libs/gm-tools-integration.js";

(() => {
  const MODULE_ID = "mk-shadowdark";
  const SUBMODULE = "Core";

  function getModuleVersion() {
    const mod = game.modules.get(MODULE_ID);
    return mod?.version ?? mod?.data?.version ?? "unknown";
  }

  function log(...args) {
    console.log(`${MODULE_ID} v${getModuleVersion()} | ${SUBMODULE} |`, ...args);
  }

  function ensureApiNamespace() {
    const mod = game.modules.get(MODULE_ID);
    if (!mod) return null;

    mod.api = mod.api ?? {};
    mod.api.version = getModuleVersion();
    return mod.api;
  }

  function initializeIntegration(api, name, install) {
    api.initialization ??= {};
    try {
      install(api);
      api.initialization[name] = "ready";
    } catch (error) {
      api.initialization[name] = "failed";
      console.error(`${MODULE_ID} | Could not initialize ${name}.`, error);
    }
  }

  Hooks.once("init", () => {
    log("init");
  });

  Hooks.once("ready", () => {
    const api = ensureApiNamespace();

    if (api) {
      initializeIntegration(api, "characterSheetIntegration", installCharacterSheetIntegration);
      initializeIntegration(api, "gmToolsIntegration", installGmToolsIntegration);
      // Base Management was removed from mk-shadowdark.
      // Keep a harmless compatibility stub so old macros/modules that call it
      // fail gracefully instead of trying to create the removed dotted actor type.
      api.createBaseActor = async () => {
        ui.notifications.warn(
          "Base Management has been removed from MK-Shadowdark. Use the separate bases module instead."
        );
        return null;
      };
    }

    log("ready");
  });
})();
