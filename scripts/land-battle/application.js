import { MODULE_ID, SIDES, STATUSES, MIN_HEX_SIZE, MAX_HEX_SIZE, DEFAULT_TOKEN_SCALE, MIN_TOKEN_SCALE, MAX_TOKEN_SCALE, MIN_TERRAIN_ANGLE, MAX_TERRAIN_ANGLE, TERRAIN_TYPES, TERRAIN_LAYOUTS, BattleError, normalizeTerrain, hexLayout, hexPosition, hexDistance, cellKey, projectBattlePoint, battleCellAtPoint, battlePath } from "./model.js";

export function battleLabel(key, data) {
  const i18n = globalThis.game?.i18n;
  const path = `MK_SHADOWDARK.landBattle.${key}`;
  return data ? i18n?.format(path, data) ?? path : i18n?.localize(path) ?? path;
}

const api = globalThis.foundry?.applications?.api;
const ApplicationBase = api?.ApplicationV2 && api?.HandlebarsApplicationMixin
  ? api.HandlebarsApplicationMixin(api.ApplicationV2) : class {};
const DRAG_TYPE = `${MODULE_ID}.landBattleUnit`;
const MOVE_STEP_MS = 220;

function miniatureAnchor(position, layout) {
  const origin = hexPosition(position.column, position.row, layout.hexHeight);
  return projectBattlePoint({ x: origin.left + layout.hexWidth / 2, y: origin.top + layout.hexRadius + 14 * layout.unitScale }, layout);
}

export class LandBattleApplication extends ApplicationBase {
  static DEFAULT_OPTIONS = {
    classes: ["mk-land-battle-window"],
    position: { width: 1180, height: 800 },
    window: { title: "MK_SHADOWDARK.landBattle.title", icon: "fa-solid fa-chess-knight", resizable: true },
  };

  static PARTS = {
    board: { template: `modules/${MODULE_ID}/templates/land-battle.hbs`, scrollable: [".mk-lb-map-scroll", ".mk-lb-sidebar"] },
  };

  constructor(scene, service, options = {}) {
    super({ ...options, id: `mk-land-battle-${scene.id}` });
    this.scene = scene;
    this.service = service;
    this.selectedId = null;
    this.deploySide = "allies";
    this.movements = new Map();
    this.animations = new Map();
    this.displayedBoard = null;
    this.terrainMode = null;
    this.terrainBrush = null;
    this.terrainPreset = "custom";
    this.openPanels = { setup: false, terrain: false, log: true };
  }

  get canEdit() { return Boolean(globalThis.game?.user?.isGM); }
  get terrainPresets() {
    const entries = globalThis.game?.modules?.get?.(MODULE_ID)?.flags?.[MODULE_ID]?.landBattleTerrain;
    return (Array.isArray(entries) ? entries : []).filter(entry => normalizeTerrain(entry) && typeof entry.id === "string");
  }

  async _prepareContext(options) {
    const context = await super._prepareContext?.(options) ?? {};
    const board = this.service.read(this.scene);
    if (!this.terrainBrush) {
      const preset = this.terrainPresets[0];
      this.terrainBrush = normalizeTerrain(preset) ?? { type: "clear", img: "", layout: "hexTile" };
      this.terrainPreset = preset?.id ?? "custom";
    }
    const layout = hexLayout(board.columns, board.rows, board.terrainAngle, board.hexSize);
    const decorate = unit => ({
      ...unit, selected: unit.id === this.selectedId, defeated: unit.hp === 0,
      statusLabel: battleLabel(unit.hp === 0 ? "defeated" : unit.status),
      sideLabel: battleLabel(unit.side), hpPercent: Math.round(100 * unit.hp / unit.maxHp),
    });
    const units = board.units.map(decorate);
    const selected = units.find(unit => unit.selected);
    const occupancy = new Map(units.filter(unit => unit.position).map(unit => [cellKey(unit.position), unit]));
    const terrain = new Map(board.terrain.map(entry => [cellKey(entry), { ...entry, label: battleLabel(`terrainTypes.${entry.type}`) }]));
    const cells = [];
    for (let row = 0; row < board.rows; row++) for (let column = 0; column < board.columns; column++) {
      const position = { column, row }, offset = hexPosition(column, row, board.hexSize);
      const unit = occupancy.get(cellKey(position));
      const coordinate = `${column + 1}:${row + 1}`;
      const tile = terrain.get(cellKey(position));
      const label = unit ? `${coordinate}, ${unit.name}, ${unit.sideLabel}, ${unit.hp}/${unit.maxHp} HP, ${unit.statusLabel}` : `${coordinate}, ${battleLabel("emptyHex")}`;
      cells.push({
        column, row, coordinate, ...offset, unit, terrain: tile, depth: row * board.columns + column + 1,
        interactive: Boolean(unit) || (this.canEdit && Boolean(this.terrainMode)),
        label: tile ? `${label}, ${tile.label}` : label,
      });
    }
    const labels = Object.fromEntries([
      "title", "round", "nextRound", "setup", "battleName", "columns", "rows", "save", "deploySide", "allies", "enemies",
      "hint", "reserves", "reserveHint", "selectHint", "unit", "name", "hp", "maxHp", "ac", "level", "status", "notes",
      "openSheet", "toReserve", "remove", "resolution", "resolutionHint", "target", "damage", "targetStatus", "resultNote",
      "recordResult", "noTargets", "battleLog", "emptyLog", "boardOnly", "observer", "noUnits", "onField",
      "hexSize", "hexSizeHint", "tokenScale", "tokenScaleHint", "terrainAngle", "terrainAngleHint",
      "terrainTitle", "terrainHint", "terrainPreset", "customTexture", "terrainType", "terrainImage", "browseTexture",
      "terrainLayout", "paintTiles", "eraseTiles", "donePainting", "fillTerrain",
    ].map(key => [key, battleLabel(key)]));
    return {
      ...context, rootId: `mk-land-battle-${this.scene.id}`, board, labels, canEdit: this.canEdit, sceneName: this.scene.name,
      battleTitle: board.name || this.scene.name, layout, cells, selected,
      painting: this.canEdit && Boolean(this.terrainMode), canMove: this.canEdit && !this.terrainMode,
      setupOpen: this.openPanels.setup, logOpen: this.openPanels.log,
      terrainOpen: this.openPanels.terrain, terrainErasing: this.terrainMode === "erase",
      terrainBrush: this.terrainBrush,
      terrainPresets: [...this.terrainPresets.map(entry => ({ value: entry.id, label: battleLabel(`terrainTypes.${entry.type}`), selected: this.terrainPreset === entry.id })),
        { value: "custom", label: battleLabel("customTexture"), selected: this.terrainPreset === "custom" }],
      terrainTypes: TERRAIN_TYPES.map(value => ({ value, label: battleLabel(`terrainTypes.${value}`), selected: value === this.terrainBrush.type })),
      terrainLayouts: TERRAIN_LAYOUTS.map(value => ({ value, label: battleLabel(`terrainLayouts.${value}`), selected: value === this.terrainBrush.layout })),
      hexSizeLimits: { min: MIN_HEX_SIZE, max: MAX_HEX_SIZE },
      tokenScaleLimits: { min: MIN_TOKEN_SCALE, max: MAX_TOKEN_SCALE },
      terrainAngleLimits: { min: MIN_TERRAIN_ANGLE, max: MAX_TERRAIN_ANGLE },
      miniatureScale: layout.unitScale * board.tokenScale / DEFAULT_TOKEN_SCALE,
      miniatures: units.filter(unit => unit.position).map(unit => {
        const anchor = miniatureAnchor(unit.position, layout);
        return { ...unit, left: anchor.x, top: anchor.y };
      }).sort((a, b) => a.top - b.top).map((unit, index) => ({ ...unit, depth: index + 1 })),
      sides: SIDES.map(value => ({ value, label: battleLabel(value), selected: value === this.deploySide })),
      selectedSides: SIDES.map(value => ({ value, label: battleLabel(value), selected: value === selected?.side })),
      statuses: STATUSES.map(value => ({ value, label: battleLabel(value), selected: value === selected?.status })),
      targetStatuses: ["unchanged", "routed"].map(value => ({ value, label: battleLabel(value) })),
      targets: selected?.position && selected.hp > 0 ? units.filter(unit => unit.position && unit.hp > 0 && unit.side !== selected.side).map(unit => ({
        ...unit, distance: hexDistance(selected.position, unit.position),
        distanceLabel: battleLabel("distance", { count: hexDistance(selected.position, unit.position) }),
      })) : [],
      forces: SIDES.map(side => ({
        side, label: battleLabel(side), count: units.filter(unit => unit.side === side && unit.position && unit.hp > 0).length,
      })),
      reserves: units.filter(unit => !unit.position),
      deployed: units.filter(unit => unit.position),
      log: board.log.slice().reverse().map(entry => ({
        round: entry.round, text: battleLabel(`log.${entry.type}`, entry), note: entry.note,
      })),
    };
  }

  _onRender(context, options) {
    super._onRender?.(context, options);
    this.events?.abort();
    this.events = new AbortController();
    const root = this.element;
    const listen = (name, listener, options = {}) => root.addEventListener(name, listener, { ...options, signal: this.events.signal });
    listen("toggle", event => {
      const panel = event.target.dataset?.battlePanel;
      if (Object.hasOwn(this.openPanels, panel)) this.openPanels[panel] = event.target.open;
    }, { capture: true });
    listen("click", event => { void this.onClick(event).catch(error => this.report(error)); });
    listen("dblclick", event => { void this.onDoubleClick(event).catch(error => this.report(error)); });
    listen("keydown", event => {
      if (!["Enter", " "].includes(event.key) || !event.target.matches(".mk-lb-hex, .mk-lb-reserve")) return;
      event.preventDefault();
      void this.onClick(event).catch(error => this.report(error));
    });
    listen("change", event => {
      if (event.target.name === "deploySide") this.deploySide = event.target.value;
      if (event.target.name === "terrainPreset" && this.canEdit) {
        const preset = this.terrainPresets.find(entry => entry.id === event.target.value);
        if (preset) this.terrainBrush = normalizeTerrain(preset);
        this.terrainPreset = preset?.id ?? "custom";
        this.openPanels.terrain = true;
        void this.render({ force: true }).catch(error => this.report(error));
      }
    });
    listen("submit", event => {
      const form = event.target.closest("form[data-battle-form]");
      if (!form) return;
      event.preventDefault();
      void this.onSubmit(form).catch(error => this.report(error));
    });
    listen("dragstart", event => this.onDragStart(event));
    listen("dragover", event => this.onDragOver(event));
    listen("dragleave", event => event.target.closest(".mk-lb-hex")?.classList.remove("is-drop-valid", "is-drop-blocked"));
    listen("dragend", () => this.clearDrag());
    listen("drop", event => { void this.onDrop(event).catch(error => this.report(error)); });
    this.animateMovements(context.board ?? this.service.read(this.scene));
    if (this.keyboardFocusId) {
      const unit = Array.from(root.querySelectorAll(".mk-lb-hex[data-unit-id], .mk-lb-reserve[data-unit-id]"))
        .find(element => element.dataset.unitId === this.keyboardFocusId);
      unit?.focus({ preventScroll: true });
      this.keyboardFocusId = null;
    }
  }

  animateMovements(board, now = performance.now()) {
    const previous = new Map(this.displayedBoard?.units.map(unit => [unit.id, unit.position]));
    this.displayedBoard = board;
    for (const animation of this.animations.values()) animation.cancel();
    this.animations.clear();
    if (globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      this.movements.clear();
      return;
    }
    const deployed = new Map(board.units.filter(unit => unit.position).map(unit => [unit.id, unit]));
    for (const [id, movement] of this.movements) {
      const unit = deployed.get(id);
      if (!unit || cellKey(movement.path.at(-1)) !== cellKey(unit.position) || now - movement.started >= movement.duration) this.movements.delete(id);
    }
    const layout = hexLayout(board.columns, board.rows, board.terrainAngle, board.hexSize);
    const elements = new Map(Array.from(this.element.querySelectorAll(".mk-lb-miniature[data-unit-id]"), element => [element.dataset.unitId, element]));
    for (const unit of deployed.values()) {
      const from = previous.get(unit.id);
      if (from && cellKey(from) !== cellKey(unit.position)) {
        const path = battlePath(board, from, unit.position, unit.id);
        if (path?.length > 1) this.movements.set(unit.id, { path, started: now, duration: (path.length - 1) * MOVE_STEP_MS });
      }
      const movement = this.movements.get(unit.id);
      const element = elements.get(unit.id);
      if (!movement || !element?.animate) { this.movements.delete(unit.id); continue; }
      const frames = movement.path.map(position => {
        const anchor = miniatureAnchor(position, layout);
        return { left: `${anchor.x}px`, top: `${anchor.y}px` };
      });
      element.draggable = false;
      // Scene hooks and local commands may both render the same move. Resume its
      // original timeline so selection, angle changes, and updates cannot restart it.
      const animation = element.animate(frames, { duration: movement.duration, easing: "linear", fill: "both" });
      animation.currentTime = Math.max(0, now - movement.started);
      this.animations.set(unit.id, animation);
      animation.onfinish = () => {
        if (this.animations.get(unit.id) !== animation) return;
        this.animations.delete(unit.id);
        this.movements.delete(unit.id);
        element.draggable = this.canEdit && !this.terrainMode;
        animation.cancel();
      };
    }
  }

  report(error) {
    console.error(`${MODULE_ID} | Land battle`, error);
    globalThis.ui?.notifications?.warn?.(battleLabel(error.key ?? "saveFailed"));
  }

  async command(command) {
    if (!this.canEdit || this.saving) return false;
    this.saving = true;
    try {
      await this.service.execute(this.scene.id, command);
      await this.render({ force: true });
      return true;
    } finally { this.saving = false; }
  }

  async onClick(event) {
    const control = event.target.closest("[data-battle-action]");
    const action = control?.dataset.battleAction;
    const selected = this.service.read(this.scene).units.find(unit => unit.id === this.selectedId);
    if (action) {
      this.lastUnitClick = null;
      event.preventDefault();
      if (action === "sheet" && selected) return this.openUnitSheet(selected.id);
      if (!this.canEdit) return;
      if (action === "terrain-browse") return this.browseTerrain(control.closest("form")?.querySelector('[name="terrainImage"]'));
      if (action === "terrain-done" || action === "terrain-erase") {
        this.terrainMode = action === "terrain-erase" ? "erase" : null;
        this.openPanels.terrain = true;
        return this.render({ force: true });
      }
      if (action === "terrain-fill") {
        this.readTerrainBrush(control.closest("form"));
        return this.command({ type: "terrainFill", terrain: this.terrainBrush });
      }
      if (action === "nextRound") return this.command({ type: "nextRound" });
      if (action === "reserve" && selected) return this.command({ type: "move", unitId: selected.id, from: selected.position, position: null });
      if (action === "remove" && selected) {
        const confirmed = await globalThis.foundry?.applications?.api?.DialogV2?.confirm({
          window: { title: battleLabel("remove") },
          content: `<p>${globalThis.foundry.utils.escapeHTML(battleLabel("removeConfirm", { name: selected.name }))}</p>`,
          rejectClose: false,
        });
        if (confirmed) { await this.command({ type: "remove", unitId: selected.id }); this.selectedId = null; }
        return;
      }
    }
    if (this.canEdit && this.terrainMode) {
      const position = this.cellFromEvent(event);
      if (position) return this.command({ type: "terrain", position, terrain: this.terrainMode === "erase" ? null : this.terrainBrush });
      return;
    }
    const unitId = event.target.closest(".mk-lb-hex[data-unit-id], .mk-lb-reserve[data-unit-id], .mk-lb-miniature[data-unit-id]")?.dataset.unitId;
    if (unitId) {
      const keyboard = event.type === "keydown";
      // Selecting rebuilds this application's board part. Track the unit rather
      // than relying on the browser to keep the first click's DOM node alive.
      if (!keyboard && (event.detail === 2 || (this.lastUnitClick?.id === unitId && Number.isFinite(event.timeStamp) && event.timeStamp - this.lastUnitClick.time >= 0 && event.timeStamp - this.lastUnitClick.time < 500))) return this.onDoubleClick(event);
      this.lastUnitClick = !keyboard && Number.isFinite(event.timeStamp) ? { id: unitId, time: event.timeStamp } : null;
      this.selectedId = unitId;
      if (keyboard) this.keyboardFocusId = unitId;
      return this.render({ force: true });
    }
    this.lastUnitClick = null;
  }

  async onDoubleClick(event) {
    if (this.terrainMode) return;
    const id = event.target.closest(".mk-lb-hex[data-unit-id], .mk-lb-reserve[data-unit-id], .mk-lb-miniature[data-unit-id]")?.dataset.unitId;
    if (!id) return;
    event.preventDefault?.();
    this.lastUnitClick = null;
    const now = performance.now();
    if (this.lastSheetOpen?.id === id && now - this.lastSheetOpen.time < 250) return;
    this.lastSheetOpen = { id, time: now };
    this.selectedId = id;
    return this.openUnitSheet(id);
  }

  async openUnitSheet(id) {
    const unit = this.service.read(this.scene).units.find(entry => entry.id === id);
    if (!unit?.actorUuid) return;
    const actor = await globalThis.fromUuid?.(unit.actorUuid);
    if (actor?.documentName === "Actor" && actor.type === "NPC" && actor.testUserPermission?.(globalThis.game?.user, "OBSERVER")) return actor.sheet?.render(true);
  }

  readTerrainBrush(form) {
    const data = Object.fromEntries(new FormData(form));
    const terrain = normalizeTerrain({ type: data.terrainType, img: data.terrainImage, layout: data.terrainLayout });
    if (!terrain) throw new BattleError("invalidTerrain");
    this.terrainBrush = terrain;
    this.terrainPreset = this.terrainPresets.find(entry => entry.type === terrain.type && entry.img === terrain.img && entry.layout === terrain.layout)?.id ?? "custom";
    this.openPanels.terrain = true;
  }

  async browseTerrain(input) {
    if (!input) return;
    const Picker = globalThis.foundry?.applications?.apps?.FilePicker?.implementation ?? globalThis.foundry?.applications?.apps?.FilePicker;
    if (typeof Picker !== "function") throw new BattleError("pickerUnavailable");
    const picker = new Picker({ type: "image", current: input.value, callback: path => { input.value = String(path ?? ""); } });
    if (typeof picker.browse === "function") return picker.browse(input.value || "");
    return picker.render(true);
  }

  async onSubmit(form) {
    if (!this.canEdit) return;
    const data = Object.fromEntries(new FormData(form));
    if (form.dataset.battleForm === "terrain-brush") {
      this.readTerrainBrush(form);
      this.terrainMode = "paint";
      return this.render({ force: true });
    }
    if (form.dataset.battleForm === "setup") return this.command({ type: "configure", ...data });
    if (form.dataset.battleForm === "unit") return this.command({ type: "update", unitId: form.dataset.unitId, patch: data });
    if (form.dataset.battleForm === "result") return this.command({ type: "result", unitId: form.dataset.unitId, ...data });
  }

  onDragStart(event) {
    this.lastUnitClick = null;
    const unitId = event.target.closest("[data-unit-id]")?.dataset.unitId;
    const unit = this.service.read(this.scene).units.find(entry => entry.id === unitId);
    if (!unit || !this.canEdit || this.terrainMode || this.movements.has(unitId)) { event.preventDefault(); return; }
    this.draggedId = unitId;
    this.selectedId = unitId;
    const data = JSON.stringify({ type: DRAG_TYPE, sceneId: this.scene.id, unitId, from: unit.position });
    event.dataTransfer.setData("text/plain", data);
    event.dataTransfer.setData("application/json", data);
    event.dataTransfer.effectAllowed = "move";
  }

  onDragOver(event) {
    if (!this.canEdit || this.terrainMode) return;
    const reserve = event.target.closest(".mk-lb-reserves");
    const cell = this.cellFromEvent(event);
    if (!reserve && !cell) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = this.draggedId ? "move" : "copy";
    const zone = cell && this.element.querySelector(`.mk-lb-hex[data-column="${cell.column}"][data-row="${cell.row}"]`);
    this.hoveredHex?.classList.remove("is-drop-valid", "is-drop-blocked");
    this.hoveredHex = zone;
    if (zone) {
      const board = this.service.read(this.scene);
      const unit = board.units.find(entry => entry.id === this.draggedId);
      const blocked = (zone.dataset.unitId && zone.dataset.unitId !== this.draggedId)
        || (unit?.position && !battlePath(board, unit.position, cell, unit.id));
      zone.classList.toggle("is-drop-valid", !blocked);
      zone.classList.toggle("is-drop-blocked", Boolean(blocked));
    }
  }

  clearDrag() {
    this.draggedId = null;
    this.hoveredHex = null;
    for (const cell of this.element?.querySelectorAll(".is-drop-valid, .is-drop-blocked") ?? []) cell.classList.remove("is-drop-valid", "is-drop-blocked");
  }

  async onDrop(event) {
    if (!this.canEdit || this.terrainMode) return;
    const reserve = event.target.closest(".mk-lb-reserves");
    const position = reserve ? null : this.cellFromEvent(event);
    if (!reserve && !position) return;
    event.preventDefault();
    event.stopPropagation();
    this.clearDrag();
    let data;
    for (const mime of ["application/json", "text/plain"]) {
      try { data = JSON.parse(event.dataTransfer.getData(mime)); if (data) break; } catch { /* Try the native payload next. */ }
    }
    if (!data) return;
    if (data.type === DRAG_TYPE) {
      if (data.sceneId !== this.scene.id) return;
      return this.command({ type: "move", unitId: data.unitId, from: data.from, position });
    }
    if (["Actor", "Token"].includes(data.type) && typeof data.uuid === "string") {
      return this.command({ type: "addActor", actorUuid: data.uuid, position, side: this.deploySide });
    }
  }

  cellFromEvent(event) {
    const miniature = event.target.closest(".mk-lb-miniature[data-unit-id]");
    if (miniature?.dataset.unitId) return this.service.read(this.scene).units.find(unit => unit.id === miniature.dataset.unitId)?.position ?? null;
    const hex = event.target.closest(".mk-lb-hex");
    if (hex) return { column: Number(hex.dataset.column), row: Number(hex.dataset.row) };
    const stage = event.target.closest(".mk-lb-map-stage");
    if (!stage) return null;
    const bounds = stage.getBoundingClientRect();
    const board = this.service.read(this.scene);
    return battleCellAtPoint({ x: event.clientX - bounds.left, y: event.clientY - bounds.top }, hexLayout(board.columns, board.rows, board.terrainAngle, board.hexSize), board);
  }

  async close(options) {
    this.events?.abort();
    for (const animation of this.animations.values()) animation.cancel();
    this.animations.clear();
    this.movements.clear();
    this.displayedBoard = null;
    return super.close(options);
  }
}
