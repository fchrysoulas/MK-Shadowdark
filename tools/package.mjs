import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { collectRuntimeFiles, createPackage, validateRuntime, verifyPackage } from "./runtime-package.mjs";

const root = process.cwd();
const { reachable } = validateRuntime(root);
const entries = collectRuntimeFiles(root).map(file => [file, readFileSync(join(root, file))]);
const archive = createPackage(entries);
const count = verifyPackage(archive, root);
const output = resolve(root, "dist", "package");
mkdirSync(output, { recursive: true });
writeFileSync(join(output, "mk-shadowdark.zip"), archive);
writeFileSync(join(output, "module.json"), readFileSync(join(root, "module.json")));
console.log(`Verified ${count} portable ZIP entries and ${reachable.length} reachable JavaScript files. Created dist/package/mk-shadowdark.zip.`);
