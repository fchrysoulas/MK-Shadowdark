import { MODULE_ID, BATTLE_FLAG } from "./model.js";
import { LandBattleService } from "./service.js";
import { LandBattleApplication, battleLabel } from "./application.js";

export function registerLandBattle(environment = globalThis) {
  const service = new LandBattleService(environment);
  const windows = new Map();
  const open = async (sceneId = environment.canvas?.scene?.id) => {
    const scene = environment.game?.scenes?.get(sceneId);
    if (!scene) { environment.ui?.notifications?.warn?.(battleLabel("needScene")); return null; }
    if (!environment.foundry?.applications?.api?.ApplicationV2) return null;
    let app = windows.get(scene.id);
    if (!app) { app = new LandBattleApplication(scene, service); windows.set(scene.id, app); }
    await app.render({ force: true });
    return app;
  };
  environment.Hooks?.on("getSceneControlButtons", controls => {
    const tools = controls?.tokens?.tools;
    if (!tools) return;
    delete tools["mk-land-battle"];
    if (!environment.canvas?.scene) return;
    tools["mk-land-battle"] = {
      name: "mk-land-battle", title: "MK_SHADOWDARK.landBattle.title", icon: "fa-solid fa-chess-knight",
      button: true, order: Object.keys(tools).length, visible: true,
      onChange: () => { void open().catch(error => console.error(`${MODULE_ID} | Land battle`, error)); },
    };
  });
  environment.Hooks?.on("updateScene", (scene, changes) => {
    const flags = changes?.flags?.[MODULE_ID];
    if (!flags || !(BATTLE_FLAG in flags || `-=${BATTLE_FLAG}` in flags)) return;
    const app = windows.get(scene.id);
    if (app?.rendered) void app.render({ force: true });
  });
  environment.Hooks?.on("deleteScene", scene => {
    void windows.get(scene.id)?.close();
    windows.delete(scene.id);
  });
  environment.Hooks?.on("closeLandBattleApplication", app => {
    if (windows.get(app.scene.id) === app) windows.delete(app.scene.id);
  });
  environment.Hooks?.once("ready", () => {
    service.register();
    const module = environment.game?.modules?.get(MODULE_ID);
    if (module) {
      module.api ??= {};
      module.api.landBattle = { open, read: sceneId => service.read(environment.game.scenes.get(sceneId)) };
    }
  });
  return { service, windows, open };
}

if (globalThis.Hooks) registerLandBattle();
