import { MODULE_ID, SUBMODULE } from "./constants.js";
import { ensureGroupActorHpDefaults, isGroupActor } from "./actors.js";
import { getSettingValue } from "./group-settings.js";
import { syncGroupTokenLight } from "./lighting.js";
import { isPrimaryActiveGm } from "./users.js";
import { mkGroupLog } from "./utils.js";
function isGroupSheetEnabled() { return getSettingValue("enableGroupActors", true) !== false; }

async function ensureExistingGroupActorHpDefaults() {
  if (!isPrimaryActiveGm()) return;

  let updated = 0;
  let failed = 0;

  for (const actor of globalThis.game?.actors ?? []) {
    if (!isGroupActor(actor)) continue;

    try {
      if (await ensureGroupActorHpDefaults(actor)) updated += 1;
    } catch (error) {
      failed += 1;
      console.error(`${MODULE_ID} | ${SUBMODULE} | Failed to set HP defaults for group actor "${actor.name}".`, error);
    }
  }

  if (updated > 0) {
    mkGroupLog(`Set HP defaults on ${updated} group actor(s).`);
  }

  if (failed > 0) {
    globalThis.ui?.notifications?.warn?.(`${MODULE_ID}: ${failed} group actor HP default update(s) failed. Check the console.`);
  }
}

async function onReadyGroupSheetMaintenance() {
  if (!isGroupSheetEnabled()) return;
  await ensureExistingGroupActorHpDefaults();

  if (!isPrimaryActiveGm()) return;

  for (const actor of globalThis.game?.actors ?? []) {
    if (!isGroupActor(actor)) continue;

    try {
      await syncGroupTokenLight(actor);
    } catch (error) {
      console.error(`${MODULE_ID} | ${SUBMODULE} | Failed to initialize group token light`, error);
    }
  }
}


export { onReadyGroupSheetMaintenance };
