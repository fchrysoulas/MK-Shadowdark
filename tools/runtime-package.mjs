import { readdirSync, readFileSync } from "node:fs";
import { posix, join } from "node:path";
import { parse } from "espree";

const DIRECTORIES = ["scripts", "styles", "templates", "lang", "assets", "packs", "icons"];
const ROOT_FILES = ["module.json", "README.md", "CHANGELOG.md", "LICENSE", "LICENSE.md", "THIRD_PARTY_NOTICES.md"];
const RETIRED_DIRECTORIES = ["scripts/character-dashboard/", "scripts/item-dashboard/", "scripts/gm-screen/", "scripts/source-tables/", "scripts/time-passes/"];

export function collectRuntimeFiles(root) {
  const files = [];
  function walk(directory) {
    let entries;
    try { entries = readdirSync(join(root, directory), { withFileTypes: true }); }
    catch (error) { if (error.code === "ENOENT") return; throw error; }
    for (const entry of entries) {
      const path = `${directory}/${entry.name}`;
      if (entry.isSymbolicLink()) throw new Error(`Runtime symlink is not portable: ${path}`);
      if (entry.isDirectory()) walk(path);
      else if (entry.isFile()) files.push(path);
    }
  }
  for (const directory of DIRECTORIES) walk(directory);
  const names = new Set(readdirSync(root));
  files.push(...ROOT_FILES.filter(file => names.has(file)));
  return files.sort();
}

export function validateRuntime(root) {
  const files = collectRuntimeFiles(root);
  const inventory = new Set(files);
  const errors = [];
  const manifest = JSON.parse(readFileSync(join(root, "module.json"), "utf8"));
  const imports = new Map();
  function requirePath(path, owner) {
    const normalized = posix.normalize(path);
    if (!inventory.has(normalized)) errors.push(`${owner}: missing or incorrectly cased runtime path ${path}`);
    return normalized;
  }
  function checkManifestResources(value) {
    if (typeof value === "string" && value.startsWith("modules/mk-shadowdark/")) requirePath(value.slice("modules/mk-shadowdark/".length), "module.json");
    else if (value && typeof value === "object") for (const entry of Object.values(value)) checkManifestResources(entry);
  }
  checkManifestResources(manifest);
  for (const path of [...manifest.esmodules ?? [], ...manifest.styles ?? [], ...(manifest.languages ?? []).map(language => language.path)]) requirePath(path, "module.json");
  for (const file of files) {
    if (RETIRED_DIRECTORIES.some(prefix => file.startsWith(prefix))) errors.push(`Stale extracted-feature file: ${file}`);
    if (!/\.(?:js|hbs|css)$/.test(file)) continue;
    const source = readFileSync(join(root, file), "utf8");
    if (file.endsWith(".js")) {
      const ast = parse(source, { ecmaVersion: "latest", sourceType: "module" });
      const dependencies = [];
      for (const statement of ast.body) {
        if (!["ImportDeclaration", "ExportNamedDeclaration", "ExportAllDeclaration"].includes(statement.type) || !statement.source) continue;
        const path = statement.source.value;
        if (path.startsWith(".")) dependencies.push(requirePath(posix.join(posix.dirname(file), path), file));
        else errors.push(`${file}: runtime static import must be browser-relative: ${path}`);
      }
      imports.set(file, dependencies);
    }
    // Core/system/other-module URLs are supplied by Foundry or optional companions.
    // Own-module paths with interpolation are covered by explicit inventories below.
    for (const match of source.matchAll(/modules\/(?:mk-shadowdark|\$\{MODULE_ID\})\/([^\s"'`<>),;]+)/g)) {
      const path = match[1];
      if (/\$\{|\{\{/.test(path)) continue;
      requirePath(path.split(/[?#]/)[0], file);
    }
    if (file.endsWith(".css")) {
      for (const match of source.matchAll(/url\(\s*["']?([^\s"')]+)["']?\s*\)/g)) {
        const path = match[1].split(/[?#]/)[0];
        if (!path || /^(?:data:|https?:|\/|modules\/|systems\/|icons\/)/.test(path)) continue;
        const resolved = posix.join(posix.dirname(file), path);
        if (/^\.\.\/\.\.\/(?:ui|icons|fonts|systems)\//.test(resolved)) continue;
        requirePath(resolved, file);
      }
    }
  }
  // These assets are selected dynamically at runtime; ship their complete families.
  for (const directory of ["templates", "assets/icons/camping", "assets/icons/effects"]) {
    if (!files.some(path => path.startsWith(`${directory}/`))) errors.push(`Missing dynamic runtime family: ${directory}`);
  }
  const reachable = new Set();
  function visit(path) { if (reachable.has(path)) return; reachable.add(path); for (const next of imports.get(path) ?? []) visit(next); }
  for (const entry of manifest.esmodules ?? []) visit(entry);
  if (errors.length) throw new Error(errors.join("\n"));
  return { files, reachable: [...reachable].sort() };
}

function crc32(data) {
  let crc = 0xffffffff;
  for (const value of data) {
    crc ^= value;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function portablePath(name) {
  return name && !name.includes("\\") && !name.includes("\0") && !name.startsWith("/")
    && !name.includes(":") && posix.normalize(name) === name && !name.split("/").includes("..");
}

export function createPackage(entries) {
  const local = [], central = [], names = new Set();
  let offset = 0;
  for (const [name, value] of entries) {
    if (!portablePath(name) || names.has(name)) throw new Error(`Invalid or duplicate ZIP path: ${name}`);
    names.add(name);
    const path = Buffer.from(name), data = Buffer.from(value), checksum = crc32(data);
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50); header.writeUInt16LE(20, 4); header.writeUInt16LE(0x800, 6);
    header.writeUInt16LE(0x21, 12); header.writeUInt32LE(checksum, 14);
    header.writeUInt32LE(data.length, 18); header.writeUInt32LE(data.length, 22); header.writeUInt16LE(path.length, 26);
    local.push(header, path, data);
    const record = Buffer.alloc(46);
    record.writeUInt32LE(0x02014b50); record.writeUInt16LE(20, 4); record.writeUInt16LE(20, 6);
    record.writeUInt16LE(0x800, 8); record.writeUInt16LE(0x21, 14); record.writeUInt32LE(checksum, 16);
    record.writeUInt32LE(data.length, 20); record.writeUInt32LE(data.length, 24);
    record.writeUInt16LE(path.length, 28); record.writeUInt32LE(offset, 42);
    central.push(record, path); offset += header.length + path.length + data.length;
  }
  const directory = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50); end.writeUInt16LE(names.size, 8); end.writeUInt16LE(names.size, 10);
  end.writeUInt32LE(directory.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, directory, end]);
}

export function readPackage(archive) {
  const entries = new Map();
  try {
    const end = archive.length - 22;
    if (end < 0 || archive.readUInt32LE(end) !== 0x06054b50 || archive.readUInt16LE(end + 20) !== 0) throw new Error("Missing ZIP directory");
    const count = archive.readUInt16LE(end + 10), start = archive.readUInt32LE(end + 16);
    if (archive.readUInt16LE(end + 4) || archive.readUInt16LE(end + 6) || archive.readUInt16LE(end + 8) !== count
      || start + archive.readUInt32LE(end + 12) !== end) throw new Error("Invalid ZIP directory");
    let cursor = start, expectedOffset = 0;
    for (let index = 0; index < count; index++) {
      if (archive.readUInt32LE(cursor) !== 0x02014b50) throw new Error("Invalid ZIP entry");
      const length = archive.readUInt16LE(cursor + 28), extra = archive.readUInt16LE(cursor + 30), comment = archive.readUInt16LE(cursor + 32);
      const name = archive.subarray(cursor + 46, cursor + 46 + length).toString("utf8");
      if (!portablePath(name) || entries.has(name)) throw new Error(`Invalid or duplicate ZIP path: ${name}`);
      const offset = archive.readUInt32LE(cursor + 42), size = archive.readUInt32LE(cursor + 24);
      if (offset !== expectedOffset || archive.readUInt32LE(offset) !== 0x04034b50 || archive.readUInt16LE(cursor + 10) !== 0
        || archive.readUInt16LE(offset + 8) !== 0 || archive.readUInt16LE(offset + 6) !== 0x800
        || archive.readUInt32LE(cursor + 20) !== size || archive.readUInt32LE(offset + 18) !== size
        || archive.readUInt32LE(offset + 22) !== size || archive.readUInt16LE(offset + 26) !== length
        || archive.readUInt16LE(offset + 28) !== 0
        || archive.subarray(offset + 30, offset + 30 + length).toString("utf8") !== name) throw new Error(`Malformed ZIP headers: ${name}`);
      const data = archive.subarray(offset + 30 + length, offset + 30 + length + size);
      expectedOffset = offset + 30 + length + size;
      if (expectedOffset > start || data.length !== size || crc32(data) !== archive.readUInt32LE(cursor + 16)
        || archive.readUInt32LE(offset + 14) !== archive.readUInt32LE(cursor + 16)) throw new Error(`Corrupt ZIP payload: ${name}`);
      entries.set(name, data);
      cursor += 46 + length + extra + comment;
    }
    if (cursor !== end || expectedOffset !== start) throw new Error("ZIP directory length mismatch");
    return entries;
  } catch (error) { throw new Error(`Invalid package: ${error.message}`); }
}

export function verifyPackage(archive, root) {
  const { files } = validateRuntime(root), entries = readPackage(archive);
  if (entries.size !== files.length) throw new Error("Package file inventory does not match the runtime");
  for (const file of files) {
    const data = entries.get(file);
    if (!data || !data.equals(readFileSync(join(root, file)))) throw new Error(`Missing or stale packaged runtime file: ${file}`);
  }
  return files.length;
}
