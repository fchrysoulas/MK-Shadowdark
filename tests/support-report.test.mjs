import test from "node:test";
import assert from "node:assert/strict";
import { buildSupportReport, openSupportReport, getSupportReportMenuDefinition } from "../scripts/support-report/support-report.js";

test("support report allowlists versions and migration counters without reading campaign contents or settings", () => {
  const reads = [];
  const environment = { game: { version: "14.1", ready: true, system: { id: "shadowdark", version: "4.0.6" },
    actors: new Proxy({}, { get: () => assert.fail("Actor contents must not be read") }),
    modules: new Map([["mk-shadowdark", { active: true, version: "1.9.36" }],
      ["mk-sd-character-sheet", { active: false, version: "0.1.0" }]]),
    settings: { get: (scope, key) => { reads.push([scope, key]); return 3; } },
    token: "secret-authentication-data", world: { title: "Private campaign" },
  } };
  const report = buildSupportReport(environment);
  assert.match(report, /14.1/);
  assert.match(report, /4.0.6/);
  assert.match(report, /1.9.36/);
  assert.match(report, /0.1.0 \(disabled\)/);
  assert.match(report, /not installed/);
  assert.equal(reads.length, 4);
  assert.doesNotMatch(report, /secret-authentication-data|Private campaign/);
  assert.doesNotThrow(() => buildSupportReport({}));
});

test("report preview is GM-only and copies locally only after the explicit Copy action", async () => {
  let options, copied;
  const environment = { game: { user: { isGM: false }, version: "<14>" },
    foundry: { applications: { api: { DialogV2: class {
      constructor(value) { options = value; } render() { return this; }
    } } } }, navigator: { clipboard: { writeText: async value => { copied = value; } } } };
  assert.equal(openSupportReport(environment), null);
  environment.game.user.isGM = true;
  openSupportReport(environment);
  assert.equal(copied, undefined);
  assert.match(options.content, /&lt;14&gt;/);
  await options.buttons.find(button => button.action === "copy").callback();
  assert.equal(copied, buildSupportReport(environment));
});

test("report registration is restricted and safely handles absent applications", () => {
  assert.equal(getSupportReportMenuDefinition({}), null);
  const definition = getSupportReportMenuDefinition({ foundry: { appv1: { api: { FormApplication: class {} } } } });
  assert.equal(definition.restricted, true);
});

test("diagnostics identify incompatible contracts and failed initialization without including raw error contents", () => {
  const report = buildSupportReport({ game: { modules: new Map([["mk-shadowdark", { active: true, api: {
    characterSheetIntegration: { contractVersion: 99 }, initialization: { characterSheetIntegration: "failed" },
    errors: ["Private actor and authentication information"],
  } }]]) } });
  assert.match(report, /incompatible contract/);
  assert.match(report, /Initialization error: characterSheetIntegration failed/);
  assert.doesNotMatch(report, /Private actor and authentication/);
});
