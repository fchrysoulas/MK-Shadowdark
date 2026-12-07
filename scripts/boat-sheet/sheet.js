import { BOAT_ACTOR_TYPE, BOAT_SHEET_ID, BOAT_ITEM_SECTIONS, BOAT_PASSENGER_CAPACITY, MODULE_ID, boatLabel, isBoatAbility } from "./constants.js";
import { getBoatCrew, buildBoatCrewData, resolveCrewActor, resolveAboardActor, getBoardingPassengers, draggedPartyMember, isParty, boatSpeed, countCrew, crewMinimum } from "./crew.js";
import { storeBoatCargo } from "./cargo.js";
import { buildGearInventoryData } from "../libs/inventory-slots.js";
import { buildInventoryCardPage, getGroupItemSelection } from "../libs/group-inventory-items.js";
import { canUnloadBoatCargoTo, discardStoredInventoryItem, unloadBoatCargo } from "../libs/stored-inventory-service.js";
import { canManageActorItems, getVaultTransferData } from "../libs/bastion-vault-transfer.js";
import { confirmGmDialog } from "../libs/dialog-v2.js";

const ActorSheetBase = globalThis.foundry?.appv1?.sheets?.ActorSheet;

function repairRate(cost, maxHull) {
  return maxHull > 0 ? Math.floor((cost ?? 0) / maxHull) : 0;
}

function sdSystem() {
  return globalThis.shadowdark ?? globalThis.game?.shadowdark;
}

async function createBoatActor({ name, folder = null } = {}) {
  if (!globalThis.game?.user?.isGM) {
    globalThis.ui?.notifications?.warn?.(boatLabel("gmCreate"));
    return null;
  }
  const data = {
    name: String(name ?? "").trim() || boatLabel("newName"), type: BOAT_ACTOR_TYPE,
    img: "icons/svg/anchor.svg",
    prototypeToken: { actorLink: true, bar1: { attribute: "attributes.hp" } },
    flags: { core: { sheetClass: BOAT_SHEET_ID } },
  };
  if (folder) data.folder = folder;
  const actor = await Actor.create(data);
  actor?.sheet?.render(true);
  return actor;
}

class MKBoatSheet extends ActorSheetBase {
  _activeEffectsCollapsed = true;

  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      classes: ["shadowdark", "sheet", "actor", "mk-boat-sheet-window"],
      template: `modules/${MODULE_ID}/templates/boat-sheet.hbs`, width: 820, height: 800, resizable: true,
      scrollY: [".mk-boat-tab-body", ".tab-effects"],
      tabs: [{ navSelector: ".mk-boat-nav", contentSelector: ".mk-boat-content", initial: "overview" }],
      dragDrop: [{ dragSelector: "[data-cargo-item-id], .mk-boat-crew-row[data-crew-uuid]", dropSelector: ".mk-boat-sheet" }],
    });
  }

  get template() { return `modules/${MODULE_ID}/templates/boat-sheet.hbs`; }
  get canManageBoat() { return Boolean(this.isEditable && canManageActorItems(this.actor)); }

  async getData(options = {}) {
    const context = await super.getData(options);
    const [crew, passengers] = await Promise.all([buildBoatCrewData(this.actor), buildBoatCrewData(this.actor, "passengers")]);
    const hp = this.actor.system?.attributes?.hp ?? { value: 0, max: 0 };
    const missing = Math.max(0, hp.max - hp.value);
    const editor = globalThis.foundry?.applications?.ux?.TextEditor?.implementation;
    const notes = this.actor.system?.notes ?? "";
    const items = Array.from(this.actor.items ?? []);
    const cargoItems = items.filter(item => !isBoatAbility(item) && item.type !== "Effect");
    const effectItems = items.filter(item => item.type === "Effect").sort((a, b) => a.name.localeCompare(b.name));
    context.effects = Object.fromEntries(["effect", "condition"].map(category => [category, {
      label: game.i18n.localize(`SHADOWDARK.item.effect.category.${category}`),
      items: effectItems.filter(item => item.system.category === category),
    }]));
    context.activeEffects = Array.from(this.actor.allApplicableEffects?.() ?? []).filter(effect => !effect.isSuppressed);
    context.predefinedEffects = await sdSystem()?.effects?.getPredefinedEffectsList?.() ?? {};
    context.hiddenSections = { activeEffects: this._activeEffectsCollapsed };
    const cargo = buildGearInventoryData(cargoItems, this.actor.system?.cargoCapacity);
    cargo.pagination = buildInventoryCardPage(cargoItems, { page: this._cargoPage });
    this._cargoPage = cargo.pagination.page;
    cargo.items = cargo.pagination.items;
    const openDetails = new Set(Array.from(this.form?.querySelectorAll("details[data-boat-detail][open]") ?? [],
      detail => detail.dataset.boatDetail));
    const excess = passengers.length - BOAT_PASSENGER_CAPACITY;
    const minimumCrew = crewMinimum(this.actor.system.crewCapacity);
    const crewCount = countCrew(crew);
    const shortCrew = crewCount < minimumCrew;
    const last = this._lastDisembarked;
    context.mk = {
      sheetId: this.appId, crewCount, aboardCount: crewCount + passengers.length,
      passengerCapacity: BOAT_PASSENGER_CAPACITY, minimumCrew, shortCrew,
      effectiveSpeed: boatSpeed(this.actor.system.speed, shortCrew),
      lastDisembarked: last && ![...crew, ...passengers].some(p => p.actorUuid === last.entry.actorUuid) ? last.entry : null,
      canEdit: this.canManageBoat,
      canManageAsGM: this.canManageBoat && game.user.isGM,
      repairEstimate: missing ? boatLabel("repairEstimate", { hp: missing, cost: missing * repairRate(this.actor.system.cost, hp.max) }) : "",
      system: this.actor.system, crew, passengers,
      manifests: [
        { key: "crew", label: boatLabel("crewManifest"), people: crew, count: crewCount, capacity: this.actor.system.crewCapacity, crew: true, moveLabel: boatLabel("toPassengers"), empty: boatLabel("noCrew") },
        { key: "passengers", label: boatLabel("passengerManifest"), people: passengers, count: passengers.length, capacity: BOAT_PASSENGER_CAPACITY, moveLabel: boatLabel("toCrew"), empty: boatLabel("noPassengers") }
      ],
      passengerOverCapacity: excess > 0 ? boatLabel(excess === 1 ? "onePassengerOver" : "passengersOver", { count: excess }) : "",
      crewOverCapacity: crewCount > Number(this.actor.system?.crewCapacity ?? 0),
      cargo,
      itemSections: await this._buildItemSections(editor, openDetails),
      notesHTML: editor?.enrichHTML ? await editor.enrichHTML(notes, {
        async: true, secrets: this.actor.isOwner, relativeTo: this.actor,
      }) : "",
    };
    return context;
  }

  async _buildItemSections(editor, openDetails) {
    const items = Array.from(this.actor.items ?? []).sort((a, b) => a.name.localeCompare(b.name));
    return Promise.all(BOAT_ITEM_SECTIONS.map(async section => ({
      ...section, label: boatLabel(section.key), emptyLabel: boatLabel(section.empty),
      addLabel: boatLabel("addItem", { type: boatLabel(section.key) }),
      items: await Promise.all(items.filter(item => item.type === section.type).map(async item => {
        const system = item.system ?? {};
        const bonus = Number(system.bonuses?.attackBonus ?? 0);
        const feature = item.type === "NPC Feature";
        const special = item.type === "NPC Special Attack";
        const ranges = Array.from(system.ranges ?? []).map(range => {
          const key = globalThis.CONFIG?.SHADOWDARK?.RANGES?.[range];
          return key ? globalThis.game?.i18n?.localize?.(key) ?? range : range;
        }).join("/");
        const properties = typeof item.getPropertyItems === "function" ? await item.getPropertyItems() : [];
        const descriptionHTML = system.description && editor?.enrichHTML ? await editor.enrichHTML(system.description, {
          secrets: this.actor.isOwner, relativeTo: item,
        }) : "";
        const display = feature ? "" : await foundry.applications.handlebars.renderTemplate(
          `systems/shadowdark/templates/_partials/${special ? "npc-special-attack" : "npc-attack"}.hbs`, {
            itemId: item.id, attackName: item.name, attackType: system.attackType,
            numAttacks: foundry.utils.escapeHTML(String(system.attack?.num ?? 1)), ranges, attackBonus: bonus,
            baseDamage: system.damage?.value, bonusDamage: Number(system.bonuses?.damageBonus ?? 0),
            special: system.damage?.special ?? "", description: descriptionHTML,
          });
        return {
          id: item.id, name: item.name, feature, display, descriptionHTML,
          extraDescription: item.type === "NPC Attack" ? descriptionHTML : "",
          detailsOpen: openDetails.has(`item-${item.id}`),
          properties: properties.filter(Boolean).map(property => property.name).join(", "),
        };
      })),
    })));
  }

  activateListeners(html) {
    super.activateListeners(html);
    html.find("[data-action='cargo-page']").on("click", event => {
      event.preventDefault();
      const page = Number(event.currentTarget.dataset.page);
      if (!Number.isSafeInteger(page) || page < 0) return;
      this._cargoPage = page;
      this.render(false);
    });
    this._activateCargoContextMenu(html);
    this._activateAbilityControls(html);
    this._activateEffectControls(html.find(".tab-effects"));
    for (const [action, event, method] of [
      ["open-crew", "click", "_onOpenCrew"], ["disembark", "click", "_onRemoveCrew"],
      ["undo-disembark", "click", "_onUndoDisembark"], ["cargo-action", "click", "_onCargoAction"],
      ["crew-role", "change", "_onCrewRole"], ["crew-quantity", "change", "_onCrewQuantity"], ["open-cargo", "click", "_onOpenCargo"],
      ["move-aboard", "click", "_onMoveAboard"],
      ["cargo-help", "click", "_onCargoHelp"],
      ["repair-hull", "click", "_onRepairHull"],
      ["create-boat-item", "click", "_onCreateBoatItem"], ["open-boat-item", "click", "_onOpenBoatItem"],
      ["remove-boat-item", "click", "_onRemoveBoatItem"], ["item-attack", "click", "_onRollBoatAttack"],
      ["display-feature", "click", "_onDisplayFeature"],
    ]) html.find(`[data-action='${action}']`).on(event, e => {
      void this[method](e).catch(error => this._reportError(error));
    });
  }

  _activateEffectControls(effectsTab) {
    effectsTab.find("[data-action='hide-section']").on("click", () => {
      this._activeEffectsCollapsed = !this._activeEffectsCollapsed;
      this.render(false);
    });
    effectsTab.find("[data-action='show-details']").on("click", event => sdSystem().utils.toggleItemDetails(event.currentTarget));
    if (this.canManageBoat) {
      effectsTab.find(".effect-control").on("click", event => {
        if (this.canManageBoat) void sdSystem().effects.onManageActiveEffect(event, this.actor).catch(error => this._reportError(error));
      });
    } else {
      effectsTab.find(".effect-control").prop("hidden", true);
      effectsTab.find("[name='predefinedEffects']").parent().prop("hidden", true);
    }
  }

  _reportError(error) {
    console.error(`${MODULE_ID} | Boat Sheet`, error);
    globalThis.ui?.notifications?.error?.(boatLabel("saveFailed"));
  }

  async _onRepairHull() {
    if (!this.canManageBoat || !game.user.isGM) return false;
    const { value, max } = this.actor.system.attributes.hp;
    const missing = max - value;
    if (missing <= 0) return false;
    const rate = repairRate(this.actor.system.cost, max);
    const quote = hp => boatLabel("repairPrice", { cost: hp * rate });
    const amount = await foundry.applications.api.DialogV2.prompt({
      classes: ["mk-boat-dialog"],
      window: { title: boatLabel("repairHull") }, rejectClose: false,
      content: `<label>${boatLabel("repairAmount")} <input type="number" name="hp" min="1" max="${missing}" step="1" value="${missing}" required></label>
        <p data-repair-price aria-live="polite">${quote(missing)}</p>`,
      render: (_event, dialog) => {
        const input = dialog.element.querySelector('[name="hp"]');
        input.addEventListener("input", () => {
          dialog.element.querySelector("[data-repair-price]").textContent = input.validity.valid ? quote(input.valueAsNumber) : "";
        });
      },
      ok: { label: boatLabel("repairHull"), callback: (_event, button) => button.form.elements.hp.valueAsNumber }
    });
    if (!Number.isInteger(amount) || amount < 1 || amount > missing) return false;
    return this._queueChange(async () => {
      if (!this.canManageBoat || !game.user.isGM) return false;
      const hull = this.actor.system.attributes.hp;
      if (value !== hull.value || max !== hull.max || rate !== repairRate(this.actor.system.cost, hull.max)) {
        ui.notifications.warn(boatLabel("repairChanged"));
        return false;
      }
      await this.actor.update({ "system.attributes.hp.value": value + amount });
      return true;
    });
  }

  _disableFields(form) {
    super._disableFields(form);
    for (const button of form.querySelectorAll("[data-action='open-crew'], [data-action='open-cargo'], [data-action='cargo-help'], [data-action='open-boat-item'], [data-action='cargo-page']")) {
      button.disabled = button.dataset.action === "open-crew"
        && Boolean(button.closest(".is-missing"));
    }
  }

  _queueChange(operation) {
    const pending = (this._pendingChange ?? Promise.resolve()).then(operation);
    this._pendingChange = pending.catch(() => {});
    return pending;
  }

  _canDragStart() { return this.canManageBoat; }
  _canDragDrop() { return this.canManageBoat; }

  _onDragStart(event) {
    if (!this.canManageBoat) return;
    const person = event.target?.closest?.(".mk-boat-crew-row[data-crew-uuid]")?.dataset?.crewUuid;
    if (person && event.dataTransfer) {
      event.dataTransfer.setData("text/plain", JSON.stringify({ type: "Actor", uuid: person }));
      return;
    }
    const card = event.target?.closest?.("[data-cargo-item-id]")?.dataset;
    const item = this.actor.items?.get?.(card?.cargoItemId);
    if (!item || !event.dataTransfer) return;
    const selection = getGroupItemSelection(item, { quantity: card.itemQuantity, sourceQuantity: card.sourceQuantity });
    if (!selection) {
      event.preventDefault();
      globalThis.ui?.notifications?.warn?.(boatLabel("cargoChanged"));
      return;
    }
    const data = {
      ...item.toDragData(), [MODULE_ID]: { cargoTransfer: {
        sourceActorUuid: this.actor.uuid, sourceItemUuid: item.uuid, sourceItemId: item.id,
        quantity: selection.quantity, sourceQuantity: selection.sourceQuantity,
      } },
    };
    event.dataTransfer.setData("text/plain", JSON.stringify(data));
    event.dataTransfer.setData("application/json", JSON.stringify(data));
    event.dataTransfer.effectAllowed = "move";
  }

  async _onDrop(event) {
    event.preventDefault();
    if (!this.canManageBoat) return false;
    const editor = globalThis.foundry?.applications?.ux?.TextEditor?.implementation;
    const member = draggedPartyMember(event);
    const data = member ?? editor?.getDragEventData?.(event);
    if (!data) return false;
    const roster = event.target?.closest?.("[data-boat-roster]")?.dataset.boatRoster;
    try {
      return await this._queueChange(async () => {
        if (!this.canManageBoat) return false;
        if (data.type === "ActiveEffect") return this._onDropActiveEffect(event, data);
        if (["Actor", "Token"].includes(data.type)) return this._addCrew(data, roster ?? "passengers");
        if (data.type !== "Item") return false;
        const transfer = getVaultTransferData(data) ?? data?.[MODULE_ID]?.groupInventoryTransfer;
        if (transfer?.sourceActorUuid === this.actor.uuid) return false;
        const item = await globalThis.Item?.implementation?.fromDropData?.(data);
        if (!item || item.documentName !== "Item") return false;
        if (transfer && (item.parent?.uuid !== transfer.sourceActorUuid
          || item.id !== transfer.sourceItemId)) return false;
        if (!transfer && (isBoatAbility(item) || item.type === "Effect")) {
          if (item.parent?.uuid === this.actor.uuid) return false;
          if (item.type === "Effect" && item.system.duration?.type === "rounds" && !game.combat) {
            ui.notifications.warn(game.i18n.localize("SHADOWDARK.item.effect.warning.add_round_item_outside_combat"));
            return false;
          }
          const copy = item.toObject();
          delete copy._id;
          return this.actor.createEmbeddedDocuments("Item", [copy]);
        }
        const card = data?.[MODULE_ID]?.cargoTransfer || data?.[MODULE_ID]?.groupInventoryTransfer ? transfer : null;
        return storeBoatCargo(this.actor, item, card);
      });
    } catch (error) { this._reportError(error); return false; }
  }

  async _addCrew(data, roster = "crew") {
    if (!this.canManageBoat) return false;
    const uuid = data.uuid ?? (data.id ? globalThis.game?.actors?.get?.(data.id)?.uuid : null);
    const linked = await resolveAboardActor(uuid);
    if (linked && isParty(linked) && roster === "passengers") {
      const people = await getBoardingPassengers(linked);
      const passengers = getBoatCrew(this.actor, "passengers");
      const aboard = new Set([...passengers, ...getBoatCrew(this.actor)].map(entry => entry.actorUuid));
      const additions = people.filter(person => !aboard.has(person.uuid)).map(person => ({ actorUuid: person.uuid, name: person.name, role: "" }));
      if (!people.length) globalThis.ui?.notifications?.warn?.(boatLabel("partyUnavailable"));
      if (!additions.length || !this._hasPassengerSpace(passengers.length + additions.length)) return false;
      await this.actor.update({ "system.passengers": [...passengers, ...additions] });
      return true;
    }
    if (!linked || isParty(linked) || linked.uuid === this.actor.uuid) {
      globalThis.ui?.notifications?.warn?.(boatLabel("crewOnly"));
      return false;
    }
    return this._placeAboard(linked.uuid, linked.name, roster);
  }

  _hasPassengerSpace(count) {
    if (count <= BOAT_PASSENGER_CAPACITY) return true;
    globalThis.ui?.notifications?.warn?.(boatLabel("passengerLimit"));
    return false;
  }

  async _placeAboard(uuid, name, roster) {
    if (!this.canManageBoat || !["crew", "passengers"].includes(roster)) return false;
    const destination = getBoatCrew(this.actor, roster);
    if (destination.some(entry => entry.actorUuid === uuid)) return false;
    if (roster === "passengers" && !this._hasPassengerSpace(destination.length + 1)) return false;
    const other = roster === "crew" ? "passengers" : "crew";
    const origin = getBoatCrew(this.actor, other);
    const person = origin.find(entry => entry.actorUuid === uuid);
    if (person?.quantity > 1 && roster === "passengers") {
      globalThis.ui?.notifications?.warn?.(boatLabel("moveIndividual"));
      return false;
    }
    const changes = { [`system.${roster}`]: [...destination, person ?? { actorUuid: uuid, name, role: "" }] };
    if (person) changes[`system.${other}`] = origin.filter(entry => entry !== person);
    await this.actor.update(changes);
    if (this._lastDisembarked?.entry.actorUuid === uuid) this._lastDisembarked = null;
    return true;
  }

  _onMoveAboard(event) {
    const uuid = this._crewUuid(event);
    const roster = this._roster(event);
    return this._queueChange(() => {
      const entry = getBoatCrew(this.actor, roster).find(person => person.actorUuid === uuid);
      return entry && this._placeAboard(uuid, entry.name, roster === "crew" ? "passengers" : "crew");
    });
  }

  _roster(event) { return event.currentTarget.closest("[data-boat-roster]")?.dataset.boatRoster === "passengers" ? "passengers" : "crew"; }
  _crewUuid(event) { return event.currentTarget.closest("[data-crew-uuid]")?.dataset.crewUuid; }
  _cargoItem(event) {
    return this.actor.items?.get?.(event.currentTarget.closest("[data-cargo-item-id]")?.dataset.cargoItemId);
  }

  async _onOpenCrew(event) {
    event.preventDefault();
    const uuid = this._crewUuid(event);
    if (!getBoatCrew(this.actor, this._roster(event)).some(entry => entry.actorUuid === uuid)) return;
    const actor = await resolveCrewActor(uuid);
    actor?.sheet?.render(true);
  }

  async _onRemoveCrew(event) {
    event.preventDefault();
    const roster = this._roster(event);
    const uuid = this._crewUuid(event);
    return this._queueChange(async () => {
      if (!this.canManageBoat) return;
      const people = getBoatCrew(this.actor, roster);
      const index = people.findIndex(entry => entry.actorUuid === uuid);
      if (index < 0) return;
      const [entry] = people.splice(index, 1);
      const previous = this._lastDisembarked;
      this._lastDisembarked = { entry, roster, index };
      try {
        await this.actor.update({ [`system.${roster}`]: people });
      } catch (error) {
        this._lastDisembarked = previous;
        throw error;
      }
    });
  }

  _onUndoDisembark(event) {
    const uuid = event.currentTarget.dataset.actorUuid;
    return this._queueChange(async () => {
      const last = this._lastDisembarked;
      if (!this.canManageBoat || !last || last.entry.actorUuid !== uuid) return false;
      if (["crew", "passengers"].some(key => getBoatCrew(this.actor, key).some(person => person.actorUuid === uuid))) return false;
      const people = getBoatCrew(this.actor, last.roster);
      if (last.roster === "passengers" && !this._hasPassengerSpace(people.length + 1)) return false;
      people.splice(last.index, 0, last.entry);
      await this.actor.update({ [`system.${last.roster}`]: people });
      this._lastDisembarked = null;
      return true;
    });
  }

  _onCrewQuantity(event) {
    const uuid = this._crewUuid(event);
    const quantity = Number(event.currentTarget.value);
    return this._queueChange(async () => {
      if (!this.canManageBoat) return false;
      const crew = getBoatCrew(this.actor);
      const entry = crew.find(person => person.actorUuid === uuid);
      if (!entry || (await resolveCrewActor(uuid))?.type !== "NPC") return false;
      if (!Number.isSafeInteger(quantity) || quantity < 1) {
        this.render(false);
        return false;
      }
      entry.quantity = quantity;
      await this.actor.update({ "system.crew": crew });
      return true;
    });
  }

  async _onCrewRole(event) {
    const uuid = this._crewUuid(event);
    const role = String(event.currentTarget.value ?? "").trim();
    return this._queueChange(async () => {
      if (!this.canManageBoat) return;
      const crew = getBoatCrew(this.actor);
      const member = crew.find(entry => entry.actorUuid === uuid);
      if (!member) return;
      member.role = role;
      await this.actor.update({ "system.crew": crew });
    });
  }

  async _onOpenCargo(event) { event.preventDefault(); this._cargoItem(event)?.sheet?.render(true); }

  _boatItem(event) {
    const id = event.currentTarget.closest("[data-boat-item-id]")?.dataset.boatItemId;
    const item = this.actor.items?.get?.(id);
    return isBoatAbility(item) ? item : null;
  }

  async _onCreateBoatItem(event) {
    event.preventDefault();
    const itemType = event.currentTarget.dataset.itemType;
    return this._queueChange(async () => {
      if (!this.canManageBoat) return false;
      const section = BOAT_ITEM_SECTIONS.find(entry => entry.type === itemType);
      if (!section) return false;
      const [item] = await this.actor.createEmbeddedDocuments("Item", [{
        name: boatLabel(section.newName), type: section.type, system: {},
      }]);
      item?.sheet?.render(true);
      return item;
    });
  }

  async _onOpenBoatItem(event) { event.preventDefault(); this._boatItem(event)?.sheet?.render(true); }

  async _onRemoveBoatItem(event) {
    event.preventDefault();
    return this._removeBoatItem(this._boatItem(event));
  }

  async _removeBoatItem(item) {
    if (!this.canManageBoat) return false;
    if (!isBoatAbility(item)) return false;
    const name = document.createElement("span");
    name.textContent = item.name;
    const confirmed = await confirmGmDialog({
      title: boatLabel("removeItem"), content: boatLabel("removeItemPrompt", { name: name.innerHTML }),
      yes: { label: boatLabel("removeItem") }, no: { label: boatLabel("close"), default: true },
      classes: ["mk-boat-dialog"],
    });
    if (!confirmed) return false;
    return this._queueChange(async () => {
      if (!this.canManageBoat || this.actor.items?.get?.(item.id) !== item) return false;
      return this.actor.deleteEmbeddedDocuments("Item", [item.id]);
    });
  }

  async _onRollBoatAttack(event) {
    event.preventDefault();
    if (!this.canManageBoat) return false;
    const item = this._boatItem(event);
    if (!item || item.type === "NPC Feature" || (item.type === "NPC Special Attack" && !Number(item.system.bonuses?.attackBonus))) return false;
    return this.actor.system?.rollAttack?.(item.id, { skipPrompt: Boolean(event.shiftKey) });
  }

  async _onDisplayFeature(event) {
    event.preventDefault();
    const item = this._boatItem(event);
    if (!this.canManageBoat || !item) return false;
    const descriptiveSpecial = item.type === "NPC Special Attack" && !Number(item.system.bonuses?.attackBonus);
    if (!descriptiveSpecial && item.type !== "NPC Feature") return false;
    const chat = globalThis.shadowdark?.chat ?? game.shadowdark?.chat;
    return chat?.showItemCard?.(item.uuid);
  }

  _activateAbilityControls(html) {
    const links = html.find(".mk-boat-npc-display a.rollable");
    links.attr({ role: "button", tabindex: this.canManageBoat ? 0 : -1, "aria-disabled": String(!this.canManageBoat) });
    if (!this.canManageBoat) return;
    links.on("keydown", event => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      event.currentTarget.dispatchEvent(new MouseEvent("click", { bubbles: true, shiftKey: event.shiftKey }));
    });
    const itemFor = row => this.actor.items.get(row.dataset.boatItemId ?? row.dataset.itemId);
    const canEdit = row => this.canManageBoat && (isBoatAbility(itemFor(row)) || itemFor(row)?.type === "Effect");
    const ContextMenu = foundry.applications.ux.ContextMenu;
    new ContextMenu(html[0], ".mk-boat-ability[data-boat-item-id], .tab-effects .item.effect[data-item-id]", [{
      name: "SHADOWDARK.sheet.general.item_edit.title", icon: '<i class="fas fa-edit"></i>', condition: canEdit,
      callback: row => canEdit(row) && itemFor(row).sheet.render(true),
    }, {
      name: "SHADOWDARK.sheet.general.item_delete.title", icon: '<i class="fas fa-trash"></i>', condition: canEdit,
      callback: row => {
        if (!canEdit(row)) return false;
        const item = itemFor(row);
        return item.type === "Effect" ? item.deleteDialog() : this._removeBoatItem(item).catch(error => this._reportError(error));
      },
    }], { jQuery: false, fixed: true });
  }

  async _onCargoHelp(event) {
    event.preventDefault();
    const DialogV2 = globalThis.foundry?.applications?.api?.DialogV2;
    if (typeof DialogV2 !== "function") return null;
    return new DialogV2({
      window: { title: boatLabel("cargoHelpTitle") },
      position: { width: 560 },
      classes: ["mk-boat-dialog"],
      content: `<article class="mk-boat-cargo-help"><p>${boatLabel("cargoHint")}</p></article>`,
      buttons: [{ action: "close", label: boatLabel("close"), default: true }],
    }).render(true);
  }

  async _onTransferCargo(row) {
    if (!this.canManageBoat) return false;
    const { cargoItemId, itemQuantity, sourceQuantity } = row.dataset;
    const item = this.actor.items.get(cargoItemId);
    const selection = item && getGroupItemSelection(item, { quantity: itemQuantity, sourceQuantity });
    if (!selection) { ui.notifications.warn(boatLabel("cargoChanged")); return false; }
    const aboard = new Set([...getBoatCrew(this.actor), ...getBoatCrew(this.actor, "passengers")].map(person => person.actorUuid));
    const destinations = Array.from(game.actors.values()).filter(actor => canUnloadBoatCargoTo(actor, game.user))
      .sort((a, b) => Number(aboard.has(b.uuid)) - Number(aboard.has(a.uuid)) || a.name.localeCompare(b.name));
    if (!destinations.length) { ui.notifications.warn(boatLabel("noDestinations")); return false; }
    const options = destinations.map((actor, index) => `<option value="${index}">${foundry.utils.escapeHTML(actor.name)}</option>`);
    const transfer = await foundry.applications.api.DialogV2.prompt({
      classes: ["mk-boat-dialog"],
      window: { title: boatLabel("transferTitle", { name: item.name }) }, rejectClose: false,
      content: `<label>${boatLabel("destination")} <select name="destination">${options.join("")}</select></label>
        <label>${boatLabel("quantity")} <input name="quantity" type="number" min="1" max="${selection.sourceQuantity}" value="${selection.quantity}" step="1" required></label>`,
      ok: { label: boatLabel("transfer"), callback: (_event, button) => ({
        target: destinations[button.form.elements.destination.value], quantity: button.form.elements.quantity.valueAsNumber
      }) }
    });
    if (!transfer?.target || !this.canManageBoat) return false;
    if (!await unloadBoatCargo(transfer.target, item, transfer.quantity, selection.sourceQuantity)) {
      ui.notifications.warn(boatLabel("transferFailed"));
      return false;
    }
    return true;
  }

  async _onCargoAction(event) {
    const button = event.currentTarget;
    const row = button.closest("[data-cargo-item-id]");
    button.closest("[popover]")?.hidePopover();
    if (button.dataset.operation === "transfer") return this._onTransferCargo(row);
    if (button.dataset.operation === "discard") return this._onTrashCargoCard(row);
  }

  _activateCargoContextMenu(html) {
    if (this._cargoContextMenu?.element?.isConnected) void this._cargoContextMenu.close({ animate: false });
    const ContextMenu = globalThis.foundry?.applications?.ux?.ContextMenu;
    const root = html?.nodeType === 1 ? html : html?.[0];
    if (!ContextMenu || !root || !this.canManageBoat) return;
    class CargoContextMenu extends ContextMenu {
      _setPosition(menu, target, options) {
        menu.classList.add("mk-boat-item-context-menu");
        return super._setPosition(menu, target, options);
      }
    }
    this._cargoContextMenu = new CargoContextMenu(root, ".mk-boat-cargo-item[data-cargo-item-id]", [{
      name: "MK_SHADOWDARK.boat.transfer",
      icon: '<i class="fas fa-right-left" aria-hidden="true"></i>',
      condition: row => Boolean(this.canManageBoat && this.actor.items?.get?.(row.dataset.cargoItemId)),
      callback: row => this._onTransferCargo(row).catch(error => this._reportError(error)),
    }, {
      name: "MK_SHADOWDARK.boat.trashCargo",
      icon: '<i class="fas fa-trash" aria-hidden="true"></i>',
      condition: row => Boolean(this.canManageBoat && this.actor.items?.get?.(row.dataset.cargoItemId)),
      callback: row => this._onTrashCargoCard(row).catch(error => this._reportError(error)),
    }], { jQuery: false, fixed: true });
  }

  async _onTrashCargoCard(row) {
    if (!this.canManageBoat) return false;
    const { cargoItemId: itemId, itemQuantity: quantity, sourceQuantity } = row?.dataset ?? {};
    const item = this.actor.items?.get?.(itemId);
    const selection = item && getGroupItemSelection(item, { quantity, sourceQuantity });
    if (!selection) {
      globalThis.ui?.notifications?.warn?.(boatLabel("cargoChanged"));
      return false;
    }
    const name = document.createElement("span");
    name.textContent = item.name;
    const confirmed = await confirmGmDialog({
      title: boatLabel("trashCargoTitle"),
      content: boatLabel("trashCargoPrompt", { name: name.innerHTML, quantity: selection.quantity }),
      yes: { label: boatLabel("trashCargo") },
      no: { label: boatLabel("close"), default: true },
      classes: ["mk-boat-dialog"],
    });
    if (!confirmed) return false;
    const current = this.actor.items?.get?.(itemId);
    const selected = current === item && getGroupItemSelection(current, { quantity, sourceQuantity });
    if (!this.canManageBoat || !selected) {
      globalThis.ui?.notifications?.warn?.(boatLabel("cargoChanged"));
      return false;
    }
    return Boolean(await discardStoredInventoryItem(current, selected));
  }

  async _onChangeInput(event) {
    if (event.target.name !== "predefinedEffects") return super._onChangeInput(event);
    const key = event.target.value.trim();
    if (key && this.canManageBoat) return sdSystem().effects.createPredefinedEffect(this.actor, key);
  }

  async _updateObject(event, formData) {
    if (!this.canManageBoat) return;
    delete formData.predefinedEffects;
    delete formData["system.passengerCapacity"];
    if (Object.hasOwn(formData, "system.cost")) {
      const number = Number(formData["system.cost"]);
      if (!Number.isFinite(number) || number < 0) {
        globalThis.ui?.notifications?.warn?.(boatLabel("invalidCost"));
        this.render(false);
        return;
      }
      formData["system.cost"] = number;
    }
    const countFields = ["attributes.ac.value", "attributes.hp.value", "attributes.hp.max", "crewCapacity", "cargoCapacity"];
    for (const path of countFields) {
      const key = `system.${path}`;
      if (!Object.hasOwn(formData, key)) continue;
      const number = Number(formData[key]);
      if (!Number.isInteger(number) || number < 0) {
        globalThis.ui?.notifications?.warn?.(boatLabel("invalidStat"));
        this.render(false);
        return;
      }
      formData[key] = number;
    }
    const valueKey = "system.attributes.hp.value";
    const maxKey = "system.attributes.hp.max";
    if (Object.hasOwn(formData, valueKey) || Object.hasOwn(formData, maxKey)) {
      formData[valueKey] = Math.min(formData[valueKey] ?? this.actor.system.attributes.hp.value,
        formData[maxKey] ?? this.actor.system.attributes.hp.max);
    }
    return super._updateObject(event, formData);
  }
}

export { createBoatActor, MKBoatSheet };
