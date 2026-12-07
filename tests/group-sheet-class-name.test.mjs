import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const GROUP_DIR = path.join(ROOT, "scripts/group-sheet");

function source(relativePath) {
  return fs.readFileSync(path.join(ROOT, relativePath), "utf8");
}

test("Group Sheet JavaScript API uses MKGroupSheet", () => {
  const sheet = source("scripts/group-sheet/sheet.js");
  const registration = source("scripts/group-sheet/registration.js");
  const entry = source("scripts/group-sheet/group-sheet.js");

  assert.match(sheet, /class\s+MKGroupSheet\s+extends\s+ActorSheetBase/);
  assert.match(sheet, /export\s*\{[\s\S]*MKGroupSheet[\s\S]*\}/);
  assert.match(registration, /const MKGroupSheet = getGroupSheetClass\(\)/);
  assert.match(source("scripts/group-sheet/refresh.js"), /instanceof\s+MKGroupSheet/);
  assert.match(registration, /registerSheet\(MODULE_ID,\s*MKGroupSheet,/);
  assert.match(entry, /export\s*\{[^}]*MKGroupSheet[^}]*\}\s*from\s*["']\.\/sheet\.js["']/);

  assert.doesNotMatch(sheet, /\bSDXGroupSheet\b/);
  assert.doesNotMatch(registration, /\bSDXGroupSheet\b/);
  assert.doesNotMatch(entry, /\bSDXGroupSheet\b/);
});

test("persisted Group Sheet ID remains compatible with existing actors", () => {
  const constants = source("scripts/group-sheet/constants.js");
  assert.match(constants, /SHEET_ID\s*=\s*`\$\{MODULE_ID\}\.SDXGroupSheet`/);
  assert.doesNotMatch(constants, /SHEET_ID\s*=.*MKGroupSheet/);
});

test("Group startup keeps dashboard hooks and registers late native classes at ready", async t => {
  const handlers = new Map();
  function subscribe(event, callback) {
    handlers.set(event, [...handlers.get(event) ?? [], callback]);
  }
  const globals = ["Hooks", "game", "CONFIG", "Actor", "Dialog", "foundry"];
  const previous = Object.fromEntries(globals.map(name => [name, globalThis[name]]));
  t.after(() => Object.assign(globalThis, previous));
  globalThis.Hooks = { on: subscribe, once: subscribe };
  const entry = await import("../scripts/group-sheet/group-sheet.js");
  const render = handlers.get("renderActorSheet")[0];
  assert.equal(handlers.get("renderMKGroupSheet")[0], render);
  assert.equal(handlers.get("renderSDXGroupSheet")[0], render);
  handlers.get("init")[0]();
  assert.equal(entry.MKGroupSheet, undefined);
  const registered = [];
  globalThis.CONFIG = { Actor: { dataModels: {} } };
  globalThis.foundry = { appv1: { sheets: { ActorSheet: class {} } }, abstract: { TypeDataModel: class {} },
    documents: { collections: { Actors: { registerSheet: (_id, Sheet) => registered.push(Sheet) } } } };
  globalThis.game = { ready: true, socket: { on() {} } };
  globalThis.Actor = { createDialog() {} };
  globalThis.Dialog = { wait() {} };
  for (const ready of [...handlers.get("ready")]) await ready();
  assert.equal(entry.registerGroupSheet(), true);
  assert.equal(registered.length, 2);
  assert.equal(registered[1], entry.MKGroupSheet);
});

test("Group Sheet implementation file set remains present", () => {
  assert.equal(fs.existsSync(GROUP_DIR), true);
  for (const file of ["sheet.js", "registration.js", "group-sheet.js", "constants.js", "dashboard-layout.js"]) {
    assert.equal(fs.existsSync(path.join(GROUP_DIR, file)), true, `${file} should exist`);
  }
  assert.equal(fs.existsSync(path.join(GROUP_DIR, "dashboard-behavior.js")), false);
});
