import {
  BASTION_ACTOR_TYPE,
  MODULE_ID,
} from "./constants.js";
import { registerBastionDataModel } from "./data-model.js";
import { createBastionActor, getBastionSheetClass } from "./sheet.js";

let bastionSheetRegistered = false;

function registerBastionSheet() {
  if (bastionSheetRegistered) return true;

  const game = globalThis.game;
  const CONFIG = globalThis.CONFIG;
  const ActorsCollection = globalThis.foundry?.documents?.collections?.Actors;
  const MKBastionSheet = getBastionSheetClass();
  if (!game || !MKBastionSheet || typeof ActorsCollection?.registerSheet !== "function" || !registerBastionDataModel()) return false;

  CONFIG.Actor.typeLabels ??= {};
  CONFIG.Actor.typeLabels[BASTION_ACTOR_TYPE] ??= "Bastion";
  CONFIG.Actor.typeIcons ??= {};
  CONFIG.Actor.typeIcons[BASTION_ACTOR_TYPE] ??= "fa-solid fa-landmark";

  ActorsCollection.registerSheet(MODULE_ID, MKBastionSheet, {
    types: [BASTION_ACTOR_TYPE],
    makeDefault: true,
    label: "MK-Shadowdark: Bastion Sheet",
  });

  game.mkShadowdark ??= {};
  game.mkShadowdark.createBastionActor = createBastionActor;
  bastionSheetRegistered = true;
  return true;
}

export { registerBastionSheet };
