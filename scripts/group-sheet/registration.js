import { MODULE_ID, SUBMODULE } from "./constants.js";
import { registerBastionSheet } from "../bastion-sheet/registration.js";
import { createGroupActor, getGroupSheetClass } from "./sheet.js";
import { getSettingValue } from "./group-settings.js";
import { patchActorCreateDialog } from "./actor-create-dialog.js";
import { registerGroupSheetSocket, handleTravelPromptChatMessage } from "./transport.js";
import { rerenderOpenGroupSheets } from "./refresh.js";
import { onReadyGroupSheetMaintenance } from "./maintenance.js";
import { actorChangesAffectGroupLight, itemChangesAffectGroupLight, isGroupLightSource,
  syncGroupTokenLightsForActor } from "./lighting.js";
import { mkGroupLog } from "./utils.js";
let groupSheetRegistered = false;
const completed = new Set();
function isGroupSheetEnabled() { return getSettingValue("enableGroupActors", true) !== false; }
// A later failed stage must not duplicate earlier hooks, sheets or transports on retry.
function completeRegistration(key, operation) {
  if (completed.has(key)) return;
  if (operation() === false) throw new Error(`Group registration stage unavailable: ${key}`);
  completed.add(key);
}
function registerHook(hooks, method, event, callback) {
  completeRegistration(`${method}:${event}`, () => hooks[method](event, callback));
}

function registerGroupSheet() {
  if (!isGroupSheetEnabled()) return false;
  if (groupSheetRegistered) return true;
  const game = globalThis.game;
  const Hooks = globalThis.Hooks;
  if (!game || typeof Hooks?.on !== "function" || typeof Hooks?.once !== "function" || !globalThis.CONFIG?.Actor) return false;

  const ActorsCollection = globalThis.foundry?.documents?.collections?.Actors;

  const MKGroupSheet = getGroupSheetClass();
  if (!MKGroupSheet || typeof ActorsCollection?.registerSheet !== "function") {
    return false;
  }

  if (!completed.has("bastion")) {
    if (!registerBastionSheet()) return false;
    completed.add("bastion");
  }
  completeRegistration("sheet", () => ActorsCollection.registerSheet(MODULE_ID, MKGroupSheet, {
    types: ["Player"],
    makeDefault: false,
    label: "MK-Shadowdark: Group Sheet",
  }));
  // Foundry derives the registry key from the class name. Older Group actors saved this name.
  completeRegistration("legacySheet", () => ActorsCollection.registerSheet(MODULE_ID, class SDXGroupSheet extends MKGroupSheet {}, {
    types: ["Player"],
    makeDefault: false,
    canBeDefault: false,
    canConfigure: false,
    label: "MK-Shadowdark: Group Sheet (legacy)",
  }));

  const dialogReady = patchActorCreateDialog();
  const socketReady = registerGroupSheetSocket();
  registerHook(Hooks, "on", "updateActor", (actor, changes) => {
    rerenderOpenGroupSheets(actor);
    if (!actorChangesAffectGroupLight(changes)) return;
    syncGroupTokenLightsForActor(actor).catch(error => {
      console.error(`${MODULE_ID} | ${SUBMODULE} | Failed to sync group token light`, error);
    });
  });
  registerHook(Hooks, "on", "deleteActor", rerenderOpenGroupSheets);
  registerHook(Hooks, "on", "createChatMessage", handleTravelPromptChatMessage);

  registerHook(Hooks, "on", "createItem", item => {
    rerenderOpenGroupSheets(item.actor);
    if (!isGroupLightSource(item)) return;
    syncGroupTokenLightsForActor(item.actor).catch(error => {
      console.error(`${MODULE_ID} | ${SUBMODULE} | Failed to sync group token light`, error);
    });
  });

  registerHook(Hooks, "on", "updateItem", (item, changes) => {
    rerenderOpenGroupSheets(item.actor);
    if (!itemChangesAffectGroupLight(changes, item)) return;
    syncGroupTokenLightsForActor(item.actor).catch(error => {
      console.error(`${MODULE_ID} | ${SUBMODULE} | Failed to sync group token light`, error);
    });
  });

  registerHook(Hooks, "on", "deleteItem", item => {
    rerenderOpenGroupSheets(item.actor);
    if (!isGroupLightSource(item)) return;
    syncGroupTokenLightsForActor(item.actor).catch(error => {
      console.error(`${MODULE_ID} | ${SUBMODULE} | Failed to sync group token light`, error);
    });
  });

  if (game.ready) {
    completeRegistration("once:ready", () => {
      void onReadyGroupSheetMaintenance().catch(error => console.error(`${MODULE_ID} | Group maintenance failed`, error));
    });
  } else {
    registerHook(Hooks, "once", "ready", onReadyGroupSheetMaintenance);
  }

  game.mkShadowdark ??= {};
  game.mkShadowdark.createGroupActor = createGroupActor;

  // Compatibility alias for worlds/macros that used the old global API name.
  game.shadowdarkExtras ??= game.mkShadowdark;

  groupSheetRegistered = Boolean(dialogReady && socketReady);
  if (groupSheetRegistered) mkGroupLog("Registered group sheet.");
  return groupSheetRegistered;
}

export { registerGroupSheet };
