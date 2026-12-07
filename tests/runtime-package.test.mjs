import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync } from "node:fs";
import { resolve, dirname, join, relative } from "node:path";
import { collectRuntimeFiles, createPackage, readPackage, validateRuntime, verifyPackage } from "../tools/runtime-package.mjs";

function fixture(t) {
  const parent = resolve("dist");
  mkdirSync(parent, { recursive: true });
  const root = mkdtempSync(join(parent, ".runtime-package-test-"));
  t.after(() => {
    const target = realpathSync(root);
    assert.ok(relative(realpathSync(parent), target).startsWith(".runtime-package-test-"));
    rmSync(target, { recursive: true });
  });
  const files = {
    "module.json": JSON.stringify({ id: "mk-shadowdark", esmodules: ["scripts/main.js"], styles: ["styles/main.css"], languages: [] }),
    "scripts/main.js": 'import { value } from "./nested/value.js"; console.log(value); const path = "modules/mk-shadowdark/templates/view.hbs";',
    "scripts/nested/value.js": "export const value = 1;",
    "styles/main.css": 'body { background: url("../assets/icon.svg"); }',
    "assets/icon.svg": "<svg/>", "assets/icons/camping/icon.svg": "<svg/>",
    "assets/icons/effects/icon.svg": "<svg/>", "templates/view.hbs": "{{name}}",
  };
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, file)), { recursive: true }); writeFileSync(join(root, file), text);
  }
  const entries = () => Object.entries(files).sort(([a], [b]) => a.localeCompare(b)).map(([file]) => [file,
    Buffer.from(files[file])]);
  return { root, files, entries };
}

test("runtime traversal checks transitive imports, exact casing, templates and CSS assets", t => {
  const f = fixture(t);
  assert.equal(validateRuntime(f.root).reachable.length, 2);
  for (const source of ['import "./nested/missing.js";', 'import "./nested/Value.js";',
    'const template = "modules/mk-shadowdark/templates/missing.hbs";']) {
    writeFileSync(join(f.root, "scripts/main.js"), source);
    assert.throws(() => validateRuntime(f.root), /missing or incorrectly cased/);
  }
  writeFileSync(join(f.root, "scripts/main.js"), f.files["scripts/main.js"]);
  writeFileSync(join(f.root, "styles/main.css"), 'body { background: url("../assets/ICON.svg"); }');
  assert.throws(() => validateRuntime(f.root), /incorrectly cased/);
});

test("release archives are reproducible, portable, complete and rooted at module.json", t => {
  const f = fixture(t);
  const first = createPackage(f.entries()), second = createPackage(f.entries());
  assert.deepEqual(first, second);
  assert.equal(verifyPackage(first, f.root), Object.keys(f.files).length);
  assert.ok(readPackage(first).has("module.json"));
  assert.deepEqual([...readPackage(first).keys()].sort(), collectRuntimeFiles(f.root));
});

test("malformed, incomplete, duplicate, nonportable and stale packages are rejected", t => {
  const f = fixture(t);
  const archive = createPackage(f.entries());
  assert.throws(() => readPackage(archive.subarray(0, -1)), /Invalid package/);
  const corrupt = Buffer.from(archive); corrupt[40] ^= 0xff;
  assert.throws(() => readPackage(corrupt), /Invalid package/);
  assert.throws(() => createPackage([["a", "1"], ["a", "2"]]), /duplicate/);
  for (const path of ["a\\b", "../a", "/a", "C:/a", "a/../b"]) assert.throws(() => createPackage([[path, "1"]]), /ZIP path/);
  assert.throws(() => verifyPackage(createPackage(f.entries().slice(1)), f.root), /inventory/);
  assert.throws(() => verifyPackage(createPackage([...f.entries(), ["node_modules/test.js", "bad"]]), f.root), /inventory/);
  writeFileSync(join(f.root, "scripts/nested/value.js"), "export const value = 2;");
  assert.throws(() => verifyPackage(archive, f.root), /stale/);
});

test("fresh packaging detects stale extracted runtimes without deleting compatibility assets", t => {
  const f = fixture(t);
  mkdirSync(join(f.root, "scripts/gm-screen"));
  writeFileSync(join(f.root, "scripts/gm-screen/obsolete.js"), "export const value = 1;");
  assert.throws(() => validateRuntime(f.root), /Stale extracted-feature/);
});
