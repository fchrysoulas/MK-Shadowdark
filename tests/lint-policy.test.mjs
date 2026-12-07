import test from "node:test";
import assert from "node:assert/strict";
import { ESLint } from "eslint";

test("lint warns about dead declarations while preserving public exports and callback conventions", async () => {
  const eslint = new ESLint();
  const [result] = await eslint.lintText("const unused = 1; export function callback(_event, value) { return value; }", { filePath: "scripts/lint-probe.js" });
  assert.equal(result.errorCount, 0);
  assert.equal(result.warningCount, 1);
  assert.equal(result.messages[0].ruleId, "no-unused-vars");
  const [invalid] = await eslint.lintText("export const value = { key: 1, key: 2 };", { filePath: "scripts/lint-probe.js" });
  assert.ok(invalid.messages.some(message => message.ruleId === "no-dupe-keys" && message.severity === 2));
});
