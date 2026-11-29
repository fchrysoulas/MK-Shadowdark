export const MODULE_ID = "mk-shadowdark";
export const BATTLE_FLAG = "landBattle";
export const MIN_SIZE = 4;
export const MAX_SIZE = 24;
export const HEX_RADIUS = 48;
export const DEFAULT_HEX_SIZE = HEX_RADIUS * 2;
export const MIN_HEX_SIZE = 48;
export const MAX_HEX_SIZE = 240;
export const DEFAULT_TOKEN_SCALE = 100;
export const MIN_TOKEN_SCALE = 25;
export const MAX_TOKEN_SCALE = 200;
export const DEFAULT_TERRAIN_ANGLE = 0;
export const MIN_TERRAIN_ANGLE = 0;
export const MAX_TERRAIN_ANGLE = 80;
export const SIDES = ["allies", "enemies"];
export const STATUSES = ["ready", "spent", "routed"];
export const TERRAIN_TYPES = ["clear", "hills", "river", "forest", "water", "dirt", "snow", "farmland", "other"];
export const TERRAIN_LAYOUTS = ["hexTile", "flat"];

function integer(value, fallback, min = 0, max = 99999) {
  if (value === null || value === undefined || String(value).trim() === "") return fallback;
  const number = Number(value);
  return Number.isInteger(number) && number >= min && number <= max ? number : fallback;
}

function text(value, max = 160) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

export function terrainTexture(value) {
  const path = text(value, 2048);
  if (typeof value !== "string" || value.trim().length > 2048 || /[\u0000-\u001f]/.test(path)) return null;
  if (/^[a-z][a-z0-9+.-]*:/i.test(path) && !/^https?:\/\//i.test(path)) return null;
  return path;
}

export function normalizeTerrain(raw) {
  const img = terrainTexture(raw?.img);
  if (!TERRAIN_TYPES.includes(raw?.type) || !TERRAIN_LAYOUTS.includes(raw?.layout) || img === null) return null;
  return { type: raw.type, img, layout: raw.layout };
}

export function validCell(cell, board) {
  return Number.isInteger(cell?.column) && Number.isInteger(cell?.row)
    && cell.column >= 0 && cell.column < board.columns && cell.row >= 0 && cell.row < board.rows;
}

export function cellKey(cell) { return `${cell.column},${cell.row}`; }

export function hexLayout(columns, rows, terrainAngle = DEFAULT_TERRAIN_ANGLE, hexSize = DEFAULT_HEX_SIZE) {
  const size = integer(hexSize, DEFAULT_HEX_SIZE, MIN_HEX_SIZE, MAX_HEX_SIZE);
  const radius = size / 2;
  const width = Math.sqrt(3) * radius;
  const boardWidth = Math.ceil(width * (columns + 0.5) + 8);
  const boardHeight = radius * (1.5 * rows + 0.5) + 8;
  const rotation = 0;
  const angle = integer(terrainAngle, DEFAULT_TERRAIN_ANGLE, MIN_TERRAIN_ANGLE, MAX_TERRAIN_ANGLE);
  const tilt = angle * Math.PI / 180;
  // An orthographic projection keeps all hexes equally sized. Its translated
  // bounds keep the tilted board inside the scroll area, including its corners.
  const a = Math.cos(rotation), b = Math.sin(rotation) * Math.cos(tilt);
  const c = -Math.sin(rotation), d = Math.cos(rotation) * Math.cos(tilt);
  const corners = [[0, 0], [boardWidth, 0], [0, boardHeight], [boardWidth, boardHeight]];
  const xs = corners.map(([x, y]) => a * x + c * y);
  const ys = corners.map(([x, y]) => b * x + d * y);
  const minX = Math.min(...xs), minY = Math.min(...ys);
  return {
    hexWidth: width, hexHeight: size, hexRadius: radius, unitScale: size / DEFAULT_HEX_SIZE,
    terrainAngle: angle, headroom: Math.ceil(72 + 76 * (1 - Math.cos(tilt))),
    width: boardWidth, height: boardHeight,
    viewWidth: Math.ceil(Math.max(...xs) - minX),
    viewHeight: Math.ceil(Math.max(...ys) - minY),
    projection: [a, b, c, d, -minX, -minY],
    transform: `matrix(${a}, ${b}, ${c}, ${d}, ${-minX}, ${-minY})`,
  };
}

export function projectBattlePoint(point, layout) {
  const [a, b, c, d, tx, ty] = layout.projection;
  return { x: a * point.x + c * point.y + tx, y: b * point.x + d * point.y + ty };
}

export function battleCellAtPoint(point, layout, board) {
  if (!Number.isFinite(point?.x) || !Number.isFinite(point?.y)) return null;
  const [a, b, c, d, tx, ty] = layout.projection;
  const determinant = a * d - b * c;
  const px = point.x - tx, py = point.y - ty;
  const x = (d * px - c * py) / determinant - 4 - layout.hexWidth / 2;
  const y = (-b * px + a * py) / determinant - 4 - layout.hexRadius;
  // Cube rounding resolves the sloped edges of the pointy, odd-row hexes.
  const q = (Math.sqrt(3) * x / 3 - y / 3) / layout.hexRadius;
  const r = 2 * y / (3 * layout.hexRadius), s = -q - r;
  let rq = Math.round(q), rr = Math.round(r), rs = Math.round(s);
  const dq = Math.abs(rq - q), dr = Math.abs(rr - r), ds = Math.abs(rs - s);
  if (dq > dr && dq > ds) rq = -rr - rs;
  else if (dr > ds) rr = -rq - rs;
  const cell = { column: rq + (rr - (rr & 1)) / 2 || 0, row: rr || 0 };
  return validCell(cell, board) ? cell : null;
}

export function hexPosition(column, row, hexSize = DEFAULT_HEX_SIZE) {
  const radius = integer(hexSize, DEFAULT_HEX_SIZE, MIN_HEX_SIZE, MAX_HEX_SIZE) / 2;
  return { left: Math.sqrt(3) * radius * (column + (row % 2) / 2) + 4, top: radius * 1.5 * row + 4 };
}

export function hexDistance(a, b) {
  const axial = cell => ({ q: cell.column - (cell.row - (cell.row & 1)) / 2, r: cell.row });
  const x = axial(a), y = axial(b);
  return (Math.abs(x.q - y.q) + Math.abs(x.r - y.r) + Math.abs(x.q + x.r - y.q - y.r)) / 2;
}

export function battlePath(board, from, to, unitId) {
  if (!validCell(from, board) || !validCell(to, board)) return null;
  const occupied = new Set(board.units.filter(unit => unit.id !== unitId && unit.position).map(unit => cellKey(unit.position)));
  if (occupied.has(cellKey(to))) return null;
  const queue = [{ position: from, parent: null }];
  const visited = new Set([cellKey(from)]);
  for (let index = 0; index < queue.length; index++) {
    const entry = queue[index], { column, row } = entry.position;
    if (cellKey(entry.position) === cellKey(to)) {
      const path = [];
      for (let step = entry; step; step = step.parent) path.push({ ...step.position });
      return path.reverse();
    }
    const offset = row & 1;
    const neighbors = [
      { column: column - 1, row }, { column: column + 1, row },
      { column: column + offset - 1, row: row - 1 }, { column: column + offset, row: row - 1 },
      { column: column + offset - 1, row: row + 1 }, { column: column + offset, row: row + 1 },
    ];
    for (const position of neighbors) {
      const key = cellKey(position);
      if (!validCell(position, board) || occupied.has(key) || visited.has(key)) continue;
      visited.add(key);
      queue.push({ position, parent: entry });
    }
  }
  return null;
}

export function normalizeBattle(raw = {}) {
  const board = {
    name: text(raw?.name) || "",
    columns: integer(raw?.columns, 10, MIN_SIZE, MAX_SIZE),
    rows: integer(raw?.rows, 8, MIN_SIZE, MAX_SIZE),
    hexSize: integer(raw?.hexSize, DEFAULT_HEX_SIZE, MIN_HEX_SIZE, MAX_HEX_SIZE),
    tokenScale: integer(raw?.tokenScale, DEFAULT_TOKEN_SCALE, MIN_TOKEN_SCALE, MAX_TOKEN_SCALE),
    terrainAngle: integer(raw?.terrainAngle, DEFAULT_TERRAIN_ANGLE, MIN_TERRAIN_ANGLE, MAX_TERRAIN_ANGLE),
    round: integer(raw?.round, 1, 1),
    revision: integer(raw?.revision, 0, 0, Number.MAX_SAFE_INTEGER),
    units: [], log: [], terrain: [],
  };
  const painted = new Set();
  for (const entry of Array.isArray(raw?.terrain) ? raw.terrain.slice(0, MAX_SIZE * MAX_SIZE) : []) {
    const terrain = normalizeTerrain(entry);
    if (!terrain || !validCell(entry, board) || painted.has(cellKey(entry))) continue;
    painted.add(cellKey(entry));
    board.terrain.push({ column: entry.column, row: entry.row, ...terrain });
  }
  const ids = new Set(), occupied = new Set();
  for (const entry of Array.isArray(raw?.units) ? raw.units.slice(0, MAX_SIZE * MAX_SIZE) : []) {
    const id = text(entry?.id, 64);
    if (!id || ids.has(id)) continue;
    ids.add(id);
    let position = validCell(entry.position, board) ? { column: entry.position.column, row: entry.position.row } : null;
    if (position && occupied.has(cellKey(position))) position = null;
    if (position) occupied.add(cellKey(position));
    const maxHp = integer(entry.maxHp, 1, 1);
    board.units.push({
      id, actorUuid: text(entry.actorUuid, 256), name: text(entry.name),
      img: text(entry.img, 2048) || "icons/svg/shield.svg",
      side: SIDES.includes(entry.side) ? entry.side : SIDES[0],
      hp: Math.min(maxHp, integer(entry.hp, maxHp)), maxHp,
      ac: integer(entry.ac, 10), level: integer(entry.level, 0),
      status: STATUSES.includes(entry.status) ? entry.status : "ready",
      notes: text(entry.notes, 1000), position,
    });
  }
  board.log = (Array.isArray(raw?.log) ? raw.log : []).slice(-60).filter(entry => entry && typeof entry === "object").map(entry => ({
    round: integer(entry.round, 1, 1), type: text(entry.type, 24),
    unit: text(entry.unit), target: text(entry.target), note: text(entry.note, 1000),
    damage: integer(entry.damage, 0),
  }));
  return board;
}

export class BattleError extends Error {
  constructor(key) { super(key); this.key = key; }
}

function requireValue(condition, key) { if (!condition) throw new BattleError(key); }

export function applyBattleCommand(raw, command) {
  const board = normalizeBattle(raw);
  const unit = board.units.find(entry => entry.id === command?.unitId);
  const log = entry => board.log.push({ round: board.round, ...entry });
  const destination = (position, excludeId) => {
    requireValue(validCell(position, board), "outside");
    requireValue(!board.units.some(entry => entry.id !== excludeId && entry.position && cellKey(entry.position) === cellKey(position)), "occupied");
    return { column: position.column, row: position.row };
  };
  switch (command?.type) {
    case "terrain": {
      requireValue(validCell(command.position, board), "outside");
      const terrain = command.terrain === null ? null : normalizeTerrain(command.terrain);
      requireValue(command.terrain === null || Boolean(terrain), "invalidTerrain");
      board.terrain = board.terrain.filter(entry => cellKey(entry) !== cellKey(command.position));
      if (terrain) board.terrain.push({ column: command.position.column, row: command.position.row, ...terrain });
      break;
    }
    case "terrainFill": {
      const terrain = normalizeTerrain(command.terrain);
      requireValue(Boolean(terrain), "invalidTerrain");
      board.terrain = [];
      for (let row = 0; row < board.rows; row++) for (let column = 0; column < board.columns; column++) board.terrain.push({ column, row, ...terrain });
      break;
    }
    case "configure": {
      const columns = integer(command.columns, null, MIN_SIZE, MAX_SIZE);
      const rows = integer(command.rows, null, MIN_SIZE, MAX_SIZE);
      requireValue(columns !== null && rows !== null, "invalidSize");
      const hexSize = command.hexSize === undefined ? board.hexSize : integer(command.hexSize, null, MIN_HEX_SIZE, MAX_HEX_SIZE);
      requireValue(hexSize !== null, "invalidHexSize");
      const tokenScale = command.tokenScale === undefined ? board.tokenScale : integer(command.tokenScale, null, MIN_TOKEN_SCALE, MAX_TOKEN_SCALE);
      requireValue(tokenScale !== null, "invalidTokenScale");
      const terrainAngle = command.terrainAngle === undefined ? board.terrainAngle : integer(command.terrainAngle, null, MIN_TERRAIN_ANGLE, MAX_TERRAIN_ANGLE);
      requireValue(terrainAngle !== null, "invalidTerrainAngle");
      requireValue(board.units.every(entry => !entry.position || validCell(entry.position, { columns, rows })), "resizeOccupied");
      Object.assign(board, { columns, rows, hexSize, tokenScale, terrainAngle, name: text(command.name) });
      break;
    }
    case "add": {
      requireValue(board.units.length < MAX_SIZE * MAX_SIZE && command.unit?.id && !board.units.some(entry => entry.id === command.unit.id), "invalidUnit");
      const position = command.position ? destination(command.position) : null;
      const added = normalizeBattle({ units: [{ ...command.unit, position: null }] }).units[0];
      requireValue(Boolean(added), "invalidUnit");
      board.units.push({ ...added, position });
      log({ type: "added", unit: added.name });
      break;
    }
    case "move": {
      requireValue(Boolean(unit), "missingUnit");
      requireValue(unit.position ? command.from && cellKey(unit.position) === cellKey(command.from) : !command.from, "staleMove");
      const position = command.position ? destination(command.position, unit.id) : null;
      if (unit.position && position) requireValue(Boolean(battlePath(board, unit.position, position, unit.id)), "blockedPath");
      unit.position = position;
      break;
    }
    case "update": {
      requireValue(Boolean(unit), "missingUnit");
      const patch = command.patch ?? {};
      for (const key of ["hp", "maxHp", "ac", "level"]) {
        if (!(key in patch)) continue;
        requireValue(integer(patch[key], null, key === "maxHp" ? 1 : 0) !== null, "invalidStats");
        unit[key] = Number(patch[key]);
      }
      unit.hp = Math.min(unit.hp, unit.maxHp);
      if ("name" in patch) { requireValue(Boolean(text(patch.name)), "invalidUnit"); unit.name = text(patch.name); }
      if ("side" in patch) { requireValue(SIDES.includes(patch.side), "invalidUnit"); unit.side = patch.side; }
      if ("status" in patch) { requireValue(STATUSES.includes(patch.status), "invalidUnit"); unit.status = patch.status; }
      if ("notes" in patch) unit.notes = text(patch.notes, 1000);
      break;
    }
    case "remove":
      requireValue(Boolean(unit), "missingUnit");
      board.units = board.units.filter(entry => entry.id !== unit.id);
      log({ type: "removed", unit: unit.name });
      break;
    case "result": {
      requireValue(command.round === undefined || integer(command.round, null, 1) === board.round, "staleRound");
      const target = board.units.find(entry => entry.id === command.targetId);
      requireValue(unit?.position && target?.position && unit.side !== target.side && unit.hp > 0 && target.hp > 0, "invalidEngagement");
      const damage = integer(command.damage, null);
      requireValue(damage !== null, "invalidStats");
      requireValue(["unchanged", "routed"].includes(command.targetStatus), "invalidUnit");
      target.hp = Math.max(0, target.hp - damage);
      if (command.targetStatus === "routed") target.status = "routed";
      if (unit.status !== "routed") unit.status = "spent";
      log({ type: "result", unit: unit.name, target: target.name, damage, note: text(command.note, 1000) });
      break;
    }
    case "nextRound":
      requireValue(board.round < 99999, "invalidStats");
      board.round += 1;
      for (const entry of board.units) if (entry.status === "spent") entry.status = "ready";
      log({ type: "round" });
      break;
    default: throw new BattleError("invalidCommand");
  }
  board.revision += 1;
  return normalizeBattle(board);
}

export function snapshotWarband(actor, { id, side = "allies" } = {}) {
  requireValue(actor?.documentName === "Actor" && actor.type === "NPC", "npcOnly");
  return normalizeBattle({ units: [{
    id, actorUuid: actor.uuid, name: actor.name,
    img: actor.token?.texture?.src || actor.prototypeToken?.texture?.src || actor.img, side,
    hp: actor.system?.attributes?.hp?.value, maxHp: actor.system?.attributes?.hp?.max,
    ac: actor.system?.attributes?.ac?.value, level: actor.system?.level?.value,
  }] }).units[0];
}
