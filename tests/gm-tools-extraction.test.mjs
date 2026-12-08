import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { installGmToolsIntegration } from "../scripts/libs/gm-tools-integration.js";
import { getGroupData } from "../scripts/group-sheet/activities.js";
import { stageEncounterMessage, rerollEncounterField } from "../scripts/group-sheet/encounters/chat.js";
import {
  getSceneEnvironmentContext, setSceneEnvironmentContext, environmentFlagChanged, migrateLegacySceneContexts
} from "../scripts/libs/environment-context.js";

test("MK-Shadowdark no longer loads the extracted GM tools or their settings", async () => {
  const manifest = JSON.parse(await readFile("module.json", "utf8"));
  assert.ok(manifest.esmodules.every(path => !/^scripts\/(gm-screen|source-tables|time-passes)\//.test(path)));
  assert.ok(manifest.styles.every(path => !path.startsWith("styles/gm-screen")));
  assert.ok(manifest.styles.includes("styles/dialog-v2.css"));
  const settings = await readFile("scripts/libs/settings.js", "utf8");
  assert.doesNotMatch(settings, /registerSetting\("(gmScreen|sourceTables|timePasses)/);
});

test("GM tools use the canonical Group and encounter operations", () => {
  const api = {};
  installGmToolsIntegration(api);
  assert.equal(api.gmToolsIntegration.contractVersion, 1);
  assert.deepEqual(api.gmToolsIntegration.capabilities, ["group", "memberStatus", "encounterData", "encounterActions"]);
  assert.equal(api.gmToolsIntegration.getGroupData, getGroupData);
  assert.equal(api.gmToolsIntegration.stageEncounterMessage, stageEncounterMessage);
  assert.equal(api.gmToolsIntegration.rerollEncounterField, rerollEncounterField);
});

test("legacy GM Screen, source-table and Time Passes macros follow the extracted module", () => {
  const tools = { active: true, api: { gmScreen: {}, sourceTables: {}, timePasses: {} } };
  globalThis.game = { modules: new Map([["mk-sd-gm-tools", tools]]) };
  const api = {};
  installGmToolsIntegration(api);
  for (const key of ["gmScreen", "sourceTables", "timePasses"]) assert.equal(api[key], tools.api[key]);
  tools.active = false;
  for (const key of ["gmScreen", "sourceTables", "timePasses"]) assert.equal(api[key], undefined);
});

test("Group services read and write the migrated Scene context", async () => {
  globalThis.game = { user: { id: "gm", isGM: true }, modules: new Map() };
  const scene = {
    flags: {
      "mk-shadowdark": { encounterContext: { terrain: "Old", dangerLevel: "unsafe", period: "day" } },
      "mk-sd-gm-tools": { encounterContext: { terrain: "Forest", dangerLevel: "risky", period: "night" } }
    },
    async setFlag(scope, key, value) { this.changed = [scope, key, value]; this.flags[scope][key] = value; }
  };
  assert.equal(getSceneEnvironmentContext(scene).terrain, "Forest");
  await setSceneEnvironmentContext({ terrain: "Sea", dangerLevel: "deadly", period: "day" }, scene);
  assert.equal(scene.changed[0], "mk-sd-gm-tools");
  assert.equal(scene.flags["mk-shadowdark"].encounterContext.terrain, "Old");
  assert.equal(environmentFlagChanged({ "flags.mk-sd-gm-tools.encounterContext": {} }), true);
  assert.equal(environmentFlagChanged({ flags: { "mk-sd-gm-tools": { encounterContext: {} } } }), true);
});

test("secondary GMs do not run the shared Scene-context migration", async () => {
  const primary = { id: "primary", isGM: true, active: true };
  const users = [primary];
  users.activeGM = primary;
  globalThis.game = { user: { id: "backup", isGM: true }, users };
  const scene = {
    flags: { "mk-shadowdark": { encounterContext: { profileId: "old" } } },
    async setFlag() { assert.fail("Only the active GM may migrate Scene data"); }
  };
  assert.equal(await migrateLegacySceneContexts({ scenes: [scene] }), 0);
});

test("canonical Group assignment services remain in MK-Shadowdark", async () => {
  const assignments = await readFile("scripts/group-sheet/assignments.js", "utf8");
  for (const name of ["setMarchingOrder", "setExplorationRole", "setCampWatches"]) assert.ok(assignments.includes(name));
});

test("canonical encounter staging persists its deployment on the source ChatMessage", async () => {
  const chat = await readFile("scripts/group-sheet/encounters/chat.js", "utf8");
  assert.match(chat, /export async function stageEncounterMessage\(message\)/);
  assert.match(chat, /openEncounterStagingDialog\(data/);
  assert.match(chat, /nextData\.staging = deepClone\(deployment\.summary\)/);
  assert.match(chat, /await updateEncounterMessage\(message, nextData\)/);
});

test("canonical encounter reveal and reroll helpers stay in MK-Shadowdark", async () => {
  const chat = await readFile("scripts/group-sheet/encounters/chat.js", "utf8");
  for (const name of ["revealEncounterMessage", "rerollEncounterField", "rerollEntireEncounter", "updateEncounterMessage"]) {
    assert.ok(chat.includes("export async function " + name));
  }
});

test("shared Group dialogs retain their theme without the GM Tools module", async () => {
  const css = await readFile("styles/dialog-v2.css", "utf8");
  assert.ok(css.includes(".mk-gm-dialog {"));
  assert.ok(css.includes("--mk-gm-text:"));
  assert.ok(css.includes(".mk-gm-dialog .dialog-buttons"));
  assert.equal(css.includes(".mk-gm-screen"), false);
});

test("migrated Scene context remains editable while GM Tools is disabled", async () => {
  globalThis.game = { user: { id: "gm", isGM: true }, modules: new Map() };
  const scene = {
    flags: { "mk-sd-gm-tools": { encounterContext: { terrain: "Forest", dangerLevel: "risky", period: "day" } } },
    getFlag(scope) { if (scope === "mk-sd-gm-tools") throw new Error("Flag scope is not active"); },
    async setFlag() { assert.fail("Inactive package flags must use the document update path"); },
    async update(changes) { this.changes = changes; }
  };
  await setSceneEnvironmentContext({ terrain: "Sea", dangerLevel: "deadly", period: "night" }, scene);
  assert.deepEqual(scene.changes, { "flags.mk-sd-gm-tools.encounterContext": {
    terrain: "Sea", dangerLevel: "deadly", period: "night", tableUuid: ""
  } });
});
