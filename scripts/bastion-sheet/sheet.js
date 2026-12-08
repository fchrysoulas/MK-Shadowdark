import { queueLinkedSheetRefresh } from "../libs/linked-sheet-refresh.js";
import {
  BASTION_ACTOR_TYPE,
  BASTION_DEFENSE_KINDS,
  BASTION_DEFAULT_TYPE,
  BASTION_SHEET_ID,
  BASTION_TYPES,
  MODULE_ID,
} from "./constants.js";
import { buildVaultData, getVaultItemSlots } from "./vault.js";
import { buildUpgradeData, getUpgradeBuildKey, normalizeBastionUpgrades, queueUpgradeUpdate } from "./upgrades.js";
import { canManageActorItems, getVaultTransferData, transferVaultItemToActor, vaultPermissionMessage } from "../libs/bastion-vault-transfer.js";
import { getSheetTheme, bindSheetThemeToggle } from "../libs/sheet-themes.js";
import { getGroupItemSelection } from "../libs/group-inventory-items.js";
import { discardStoredInventoryItem, transferStoredInventoryItem } from "../libs/stored-inventory-service.js";
import { activateStoredInventoryContextMenu, deleteStoredInventoryItem, prepareStoredInventoryTemplate } from "../libs/stored-inventory-ui.js";


function getBastionType(key) {
  return BASTION_TYPES.find(type => type.key === key) ?? BASTION_TYPES[0];
}

function getDefenseId(kind, entry, index) {
  return String(entry?.id || `${kind}-${index + 1}`);
}

function normalizeDefenseList(kind, entries) {
  return Array.isArray(entries)
    ? entries.map((entry, index) => ({
      id: getDefenseId(kind, entry, index),
      actorUuid: String(entry?.actorUuid ?? entry?.uuid ?? "").trim(),
      name: String(entry?.name ?? ""),
      quantity: Math.max(1, Math.floor(getNumber(entry?.quantity, 1))),
      notes: String(entry?.notes ?? ""),
    }))
    : [];
}

async function resolveActorFromUuid(uuid) {
  if (!uuid || typeof globalThis.fromUuid !== "function") return null;

  let document;
  try {
    document = await fromUuid(uuid);
  } catch (error) {
    console.warn(`${MODULE_ID} | Could not resolve bastion defense actor ${uuid}`, error);
    return null;
  }

  if (document?.documentName === "Actor") return document;
  if (document?.documentName === "Token") return document.actor ?? null;
  return null;
}

function getDropEventData(event) {
  const nativeEvent = event?.originalEvent ?? event;

  try {
    const data = globalThis.foundry?.applications?.ux?.TextEditor?.implementation?.getDragEventData?.(nativeEvent);
    if (data) return data;
  } catch (_error) {
    // Use the browser drag payload fallback below.
  }

  for (const mime of ["application/json", "text/plain"]) {
    const raw = nativeEvent?.dataTransfer?.getData?.(mime);
    if (!raw) continue;
    try {
      return JSON.parse(raw);
    } catch (_error) {
      // Try the next supported payload type.
    }
  }

  return null;
}

function isItemDropData(data) {
  return String(data?.type ?? data?.documentName ?? "").toLowerCase() === "item";
}

async function buildDefenseData(defenses, hasGranary) {
  const result = {};

  for (const kind of Object.values(BASTION_DEFENSE_KINDS)) {
    result[kind] = await Promise.all((defenses[kind] ?? []).map(async entry => {
      const actor = await resolveActorFromUuid(entry.actorUuid);
      const hpValue = Number(actor?.system?.attributes?.hp?.value);
      const hpMax = Number(actor?.system?.attributes?.hp?.max);
      const hasHp = Boolean(actor) && (Number.isFinite(hpValue) || Number.isFinite(hpMax));
      const currentHp = Number.isFinite(hpValue) ? hpValue : 0;
      const maximumHp = Number.isFinite(hpMax) ? hpMax : currentHp;
      const hpPercent = hasHp && maximumHp > 0
        ? Math.min(100, Math.max(0, Math.round((currentHp / maximumHp) * 100)))
        : 0;
      const rawLevel = actor?.system?.level?.value;
      const level = rawLevel === undefined || rawLevel === null || String(rawLevel).trim() === ""
        ? NaN
        : Number(rawLevel);
      const hasWages = kind === BASTION_DEFENSE_KINDS.warbands
        && Number.isInteger(level) && level >= 0;

      return {
        ...entry,
        actorUuid: actor?.uuid ?? entry.actorUuid,
        actorExists: Boolean(actor),
        hasHp,
        hp: hasHp
          ? {
            value: currentHp,
            max: maximumHp,
            percent: hpPercent,
          }
          : null,
        img: actor?.img ?? "icons/svg/mystery-man.svg",
        name: actor?.name ?? entry.name,
        hasWages,
        level: hasWages ? level : null,
        weeklyWages: hasWages ? Math.max(0, 3 * level - (hasGranary ? 3 : 0)) * entry.quantity : null,
      };
    }));
  }

  return result;
}

function getBastionState(actor) {
  const state = actor?.getFlag?.(MODULE_ID, "bastion") ?? {};
  const type = getBastionType(state.type || BASTION_DEFAULT_TYPE);
  const upgrades = normalizeBastionUpgrades(state.upgrades);
  const defenses = {
    siegeWeapons: normalizeDefenseList(
      BASTION_DEFENSE_KINDS.siegeWeapons,
      state.defenses?.[BASTION_DEFENSE_KINDS.siegeWeapons]
    ),
    warbands: normalizeDefenseList(
      BASTION_DEFENSE_KINDS.warbands,
      state.defenses?.[BASTION_DEFENSE_KINDS.warbands]
    ),
  };

  return { type, upgrades, defenses };
}

function getNumber(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function rerenderOpenBastionSheets(updatedActor) {
  if (!updatedActor?.uuid || !MKBastionSheet) return;

  for (const app of Object.values(globalThis.ui?.windows ?? {})) {
    if (!(app instanceof MKBastionSheet) || !app.rendered) continue;
    const state = getBastionState(app.actor);
    if (Object.values(state.defenses).some(entries => (
      entries.some(entry => entry.actorUuid === updatedActor.uuid)
    ))) queueLinkedSheetRefresh(app);
  }
}

function canEditBastion(sheet) {
  return Boolean(sheet.isEditable && globalThis.game?.user?.isGM);
}

function canManageVault(sheet) {
  return Boolean(sheet.isEditable && canManageActorItems(sheet.actor));
}

async function createBastionActor({ name = "New Bastion", folder = null } = {}) {
  if (!game.user?.isGM) {
    ui.notifications?.warn?.("Only the GM can create a Bastion.");
    return null;
  }

  const type = BASTION_TYPES[0];
  const actorData = {
    name: String(name || "").trim() || "New Bastion",
    type: BASTION_ACTOR_TYPE,
    img: "icons/svg/castle.svg",
    system: {
      attributes: {
        ac: { value: type.ac },
        hp: {
          value: type.hp,
          max: type.hp,
        },
      },
      coins: {
        gp: 0,
        sp: 0,
        cp: 0,
      },
    },
    flags: {
      core: {
        sheetClass: BASTION_SHEET_ID,
      },
      [MODULE_ID]: {
        isBastion: true,
        bastion: {
          type: type.key,
          upgrades: [],
          defenses: {
            siegeWeapons: [],
            warbands: [],
          },
        },
      },
    },
  };

  if (folder) actorData.folder = folder;

  const actor = await Actor.create(actorData);
  actor?.sheet?.render(true);
  return actor;
}

const defineBastionSheet = ActorSheetBase => class MKBastionSheet extends ActorSheetBase {
  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      classes: ["shadowdark", "sheet", "actor", "mk-bastion-sheet-window"],
      template: `modules/${MODULE_ID}/templates/bastion-sheet.hbs`,
      width: 980,
      height: 760,
      resizable: true,
      scrollY: [".mk-bastion-tab-body"],
      tabs: [
        {
          navSelector: ".mk-bastion-nav",
          contentSelector: ".mk-bastion-content",
          initial: "overview",
        },
      ],
      dragDrop: [
        {
          dragSelector: null,
          dropSelector: ".mk-bastion-sheet",
        },
      ],
    });
  }

  get template() {
    return `modules/${MODULE_ID}/templates/bastion-sheet.hbs`;
  }

  _disableFields(form) {
    super._disableFields(form);
    for (const button of form.querySelectorAll("[data-action='open-vault-item'], [data-action='open-defense-actor'], [data-action='vault-page'], [data-action='toggle-sheet-theme']")) {
      button.disabled = false;
    }
  }

  async getData(options = {}) {
    await prepareStoredInventoryTemplate();
    const context = await super.getData(options);
    const state = getBastionState(this.actor);
    const installedCount = state.upgrades.length;
    const hasVault = state.upgrades.includes("vault");
    const hasGranary = state.upgrades.includes("granary");
    const defenseCount = state.defenses.siegeWeapons.length + state.defenses.warbands.length;
    const defenses = await buildDefenseData(state.defenses, hasGranary);
    const canEdit = canEditBastion(this);
    const hpMax = state.type.hp;
    const hpValue = Math.min(
      Math.max(getNumber(this.actor.system?.attributes?.hp?.value, hpMax), 0),
      hpMax
    );

    const vault = buildVaultData(this.actor.items, undefined, { page: this._vaultPage });
    this._vaultPage = vault.pagination.page;
    context.mk = {
      isBastion: true,
      theme: getSheetTheme("bastion"),
      canEditBastion: canEdit,
      canManageVault: canManageVault(this),
      bastion: {
        type: state.type,
        location: String(this.actor.system?.location ?? ""),
        hasVault,
        hasGranary,
        defenseCount,
        types: BASTION_TYPES.map(type => ({
          ...type,
          selected: type.key === state.type.key,
        })),
        hp: {
          value: hpValue,
          max: hpMax,
          percent: hpMax > 0 ? Math.min(100, Math.round((hpValue / hpMax) * 100)) : 0,
        },
        ac: state.type.ac,
        defenses,
        warbandWages: {
          weeklyTotal: defenses.warbands.reduce((total, entry) => total + (entry.weeklyWages ?? 0), 0),
          incomplete: defenses.warbands.some(entry => !entry.hasWages),
        },
        vault: {
          ...vault,
          gold: Math.max(0, Math.floor(getNumber(this.actor.system?.coins?.gp, 0))),
        },
        upgrades: buildUpgradeData(state.upgrades, state.type.upgrades, canEdit),
        installedCount,
        upgradeLimit: state.type.upgrades,
      },
    };

    return context;
  }

  activateListeners(html) {
    super.activateListeners(html);
    bindSheetThemeToggle(html, "bastion");
    this._activateVaultContextMenu(html);
    html.find("[data-action='vault-page']").on("click", event => {
      event.preventDefault();
      const page = Number(event.currentTarget.dataset.page);
      if (!Number.isSafeInteger(page) || page < 0) return;
      this._vaultPage = page;
      this.render(false);
    });

    html.find("[data-action='change-bastion-type']").on("change", event => {
      this._onChangeBastionType(event);
    });

    html.find("[data-action='toggle-bastion-upgrade']").on("click", event => {
      this._onToggleBastionUpgrade(event);
    });

    html.find("[data-action='update-defense']").on("change", event => {
      this._onUpdateDefense(event);
    });

    html.find("[data-action='remove-defense']").on("click", event => {
      this._onRemoveDefense(event);
    });

    html.find("[data-action='open-defense-actor']").on("click", event => {
      this._onOpenDefenseActor(event);
    });

    html.find("[data-action='open-vault-item']").on("click", event => {
      this._onOpenVaultItem(event);
    });

    html.find("[data-action='update-vault-gold']").on("change", event => {
      this._onUpdateVaultGold(event);
    });

    html[0]?.querySelectorAll("[data-defense-dropzone='true']").forEach(dropzone => {
      dropzone.addEventListener("dragenter", event => this._onDefenseDragEnter(event), true);
      dropzone.addEventListener("dragover", event => this._onDefenseDragOver(event), true);
      dropzone.addEventListener("dragleave", event => this._onDefenseDragLeave(event), true);
      dropzone.addEventListener("drop", event => this._onDefenseDragLeave(event), true);
    });

    html[0]?.querySelectorAll("[data-vault-dropzone='true']").forEach(dropzone => {
      dropzone.addEventListener("dragenter", event => this._onVaultDragEnter(event), true);
      dropzone.addEventListener("dragover", event => this._onVaultDragOver(event), true);
      dropzone.addEventListener("dragleave", event => this._onVaultDragLeave(event), true);
      dropzone.addEventListener("drop", event => this._onVaultDragLeave(event), true);
    });

    html[0]?.querySelectorAll("[data-vault-trash-dropzone='true']").forEach(dropzone => {
      dropzone.addEventListener("dragenter", event => this._onVaultTrashDragEnter(event), true);
      dropzone.addEventListener("dragover", event => this._onVaultTrashDragOver(event), true);
      dropzone.addEventListener("dragleave", event => this._onVaultTrashDragLeave(event), true);
      dropzone.addEventListener("drop", event => this._onVaultTrashDragLeave(event), true);
    });

    html[0]?.querySelectorAll("[data-vault-item-id]").forEach(itemElement => {
      itemElement.draggable = canManageVault(this);
      itemElement.addEventListener("dragstart", event => this._onVaultItemDragStart(event));
    });
  }

  async _onChangeBastionType(event) {
    if (!canEditBastion(this)) return;

    const type = getBastionType(event.currentTarget.value);
    const currentState = getBastionState(this.actor);
    if (currentState.upgrades.length > type.upgrades) {
      ui.notifications?.warn?.(
        `Remove ${currentState.upgrades.length - type.upgrades} upgrade(s) before changing to a ${type.name}.`
      );
      return;
    }

    const currentHp = getNumber(this.actor.system?.attributes?.hp?.value, type.hp);

    await this.actor.update({
      [`flags.${MODULE_ID}.bastion.type`]: type.key,
      "system.attributes.ac.value": type.ac,
      "system.attributes.hp.max": type.hp,
      "system.attributes.hp.value": Math.min(currentHp, type.hp),
    });
  }

  async _onToggleBastionUpgrade(event) {
    if (!canEditBastion(this)) return;

    const key = getUpgradeBuildKey(
      String(event.currentTarget.dataset.upgradeKey ?? ""),
      Number(event.currentTarget.dataset.upgradeBuild ?? 1)
    );
    if (!key) return;

    await queueUpgradeUpdate(this.actor, async () => {
      if (!canEditBastion(this)) return;
      const state = getBastionState(this.actor);
      const installed = state.upgrades.includes(key);
      if (!installed && state.upgrades.length >= state.type.upgrades) {
        ui.notifications?.warn?.(`This ${state.type.name} supports only ${state.type.upgrades} upgrades.`);
        return;
      }

      const upgrades = installed
        ? state.upgrades.filter(entry => entry !== key)
        : [...state.upgrades, key];

      await this.actor.update({
        [`flags.${MODULE_ID}.bastion.upgrades`]: upgrades,
      });
    });
  }

  async _onUpdateDefense(event) {
    if (!canEditBastion(this)) return;

    const element = event.currentTarget;
    const kind = String(element.dataset.defenseKind ?? "");
    const id = String(element.dataset.defenseId ?? "");
    const field = String(element.dataset.defenseField ?? "");
    if (!Object.values(BASTION_DEFENSE_KINDS).includes(kind) || !id) return;
    if (!["quantity", "notes"].includes(field)) return;

    const state = getBastionState(this.actor);
    const entries = state.defenses[kind].map(entry => {
      if (entry.id !== id) return entry;

      const value = field === "quantity"
        ? Math.max(1, Math.floor(getNumber(element.value, 1)))
        : String(element.value ?? "");

      return { ...entry, [field]: value };
    });

    await this.actor.update({
      [`flags.${MODULE_ID}.bastion.defenses.${kind}`]: entries,
    });
  }

  async _onOpenDefenseActor(event) {
    const uuid = String(event.currentTarget.dataset.defenseUuid ?? "").trim();
    const actor = await resolveActorFromUuid(uuid);
    if (!actor) {
      ui.notifications?.warn?.("The linked defense actor could not be found.");
      return;
    }

    actor.sheet?.render(true);
  }

  async _onOpenVaultItem(event) {
    const itemId = String(event.currentTarget.dataset.vaultItemId ?? "").trim();
    const item = this.actor.items?.get?.(itemId)
      ?? Array.from(this.actor.items ?? []).find(candidate => candidate.id === itemId);
    if (!item) {
      ui.notifications?.warn?.("The stored vault item could not be found.");
      return;
    }

    item.sheet?.render(true);
  }

  _activateVaultContextMenu(html) {
    activateStoredInventoryContextMenu(this, html, {
      theme: "bastion", selector: ".mk-bastion-vault-item[data-vault-item-id]", itemIdKey: "vaultItemId",
      canManage: () => canManageVault(this), onDelete: row => this._onDeleteVaultItem(row),
    });
  }

  async _onDeleteVaultItem(row) {
    return deleteStoredInventoryItem(this, row, {
      theme: "bastion", itemIdKey: "vaultItemId", canManage: () => canManageVault(this),
    });
  }

  async _onUpdateVaultGold(event) {
    if (!canEditBastion(this)) return;

    const value = Math.max(0, Math.floor(getNumber(event.currentTarget.value, 0)));
    event.currentTarget.value = value;
    await this.actor.update({ "system.coins.gp": value });
  }

  _onVaultItemDragStart(event) {
    if (!canManageVault(this)) {
      event.preventDefault();
      return;
    }
    const itemId = String(event.currentTarget.dataset.vaultItemId ?? "").trim();
    const item = this.actor.items?.get?.(itemId)
      ?? Array.from(this.actor.items ?? []).find(candidate => candidate.id === itemId);
    if (!item || !event.dataTransfer) return;

    let dragData;
    try {
      dragData = item.toDragData?.() ?? {
        type: "Item",
        uuid: item.uuid,
        id: item.id,
      };
    } catch (_error) {
      dragData = {
        type: "Item",
        uuid: item.uuid,
        id: item.id,
      };
    }

    dragData = {
      ...dragData,
      [MODULE_ID]: {
        ...(dragData[MODULE_ID] ?? {}),
        vaultTransfer: {
          sourceActorUuid: this.actor.uuid,
          sourceItemUuid: item.uuid,
          sourceItemId: item.id,
        },
      },
    };
    const payload = JSON.stringify(dragData);
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("application/json", payload);
    event.dataTransfer.setData("text/plain", payload);
  }

  async _onRemoveDefense(event) {
    if (!canEditBastion(this)) return;

    const kind = String(event.currentTarget.dataset.defenseKind ?? "");
    const id = String(event.currentTarget.dataset.defenseId ?? "");
    if (!Object.values(BASTION_DEFENSE_KINDS).includes(kind) || !id) return;

    const state = getBastionState(this.actor);
    const entries = state.defenses[kind].filter(entry => entry.id !== id);
    await this.actor.update({
      [`flags.${MODULE_ID}.bastion.defenses.${kind}`]: entries,
    });
  }

  _onDefenseDragEnter(event) {
    event.currentTarget.classList.add("is-drag-over");
  }

  _onDefenseDragOver(event) {
    if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
    event.currentTarget.classList.add("is-drag-over");
  }

  _onDefenseDragLeave(event) {
    const dropzone = event.currentTarget;
    if (!dropzone.contains(event.relatedTarget)) dropzone.classList.remove("is-drag-over");
  }

  _onVaultDragEnter(event) {
    if (!canManageVault(this)) return;
    event.currentTarget.classList.add("is-drag-over");
  }

  _onVaultDragOver(event) {
    if (!canManageVault(this)) {
      if (event.dataTransfer) event.dataTransfer.dropEffect = "none";
      return;
    }
    if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
    event.currentTarget.classList.add("is-drag-over");
  }

  _onVaultDragLeave(event) {
    const dropzone = event.currentTarget;
    if (!dropzone.contains(event.relatedTarget)) dropzone.classList.remove("is-drag-over");
  }

  _onVaultTrashDragEnter(event) {
    if (!canManageVault(this)) return;
    event.currentTarget.classList.add("is-drag-over");
  }

  _onVaultTrashDragOver(event) {
    if (!canManageVault(this)) {
      if (event.dataTransfer) event.dataTransfer.dropEffect = "none";
      return;
    }
    if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
    event.currentTarget.classList.add("is-drag-over");
  }

  _onVaultTrashDragLeave(event) {
    const dropzone = event.currentTarget;
    if (!dropzone.contains(event.relatedTarget)) dropzone.classList.remove("is-drag-over");
  }

  async _onDrop(event) {
    event.preventDefault();

    const data = getDropEventData(event);
    const dropzone = event.target?.closest?.("[data-defense-dropzone='true']");
    const trashDropzone = event.target?.closest?.("[data-vault-trash-dropzone='true']");
    const vaultDropzone = event.target?.closest?.("[data-vault-dropzone='true']");
    if (!dropzone && !vaultDropzone && !trashDropzone) {
      if (isItemDropData(data)) {
        ui.notifications?.warn?.(
          getBastionState(this.actor).upgrades.includes("vault")
            ? "Drop items into the Vault grid."
            : "Install the Vault upgrade before storing items here."
        );
        return false;
      }
      return super._onDrop(event);
    }

    if (trashDropzone) return this._onVaultTrashDrop(event, data, trashDropzone);
    if (vaultDropzone) return this._onVaultDrop(event, data, vaultDropzone);

    dropzone.classList.remove("is-drag-over");

    if (!canEditBastion(this)) {
      ui.notifications?.warn?.("Only the GM can add defenses to a bastion.");
      return false;
    }

    const kind = String(dropzone.dataset.defenseKind ?? "");
    if (!Object.values(BASTION_DEFENSE_KINDS).includes(kind)) return false;

    const droppedActor = await this._resolveDroppedActor(data);
    if (!droppedActor) {
      ui.notifications?.warn?.("Drop an NPC actor into this defense section.");
      return false;
    }

    if (String(droppedActor.type ?? "").toUpperCase() !== "NPC") {
      ui.notifications?.warn?.("Only NPC actors can be added as bastion defenses.");
      return false;
    }

    const actorUuid = String(droppedActor.uuid ?? "").trim();
    if (!actorUuid) {
      ui.notifications?.warn?.("The dropped NPC does not have a usable actor UUID.");
      return false;
    }

    const state = getBastionState(this.actor);
    const entries = [...state.defenses[kind]];
    if (entries.some(entry => entry.actorUuid === actorUuid)) {
      ui.notifications?.info?.("That NPC is already assigned to this defense section.");
      return false;
    }

    const id = foundry.utils.randomID?.(16) ?? `${kind}-${Date.now()}`;
    entries.push({
      id,
      actorUuid,
      name: droppedActor.name,
      quantity: 1,
      notes: "",
    });

    await this.actor.update({
      [`flags.${MODULE_ID}.bastion.defenses.${kind}`]: entries,
    });
    return false;
  }

  async _onVaultTrashDrop(event, data, dropzone) {
    dropzone.classList.remove("is-drag-over");
    event.stopPropagation();

    if (!canManageVault(this)) {
      ui.notifications?.warn?.(vaultPermissionMessage("ownerOnly"));
      return false;
    }

    const transfer = getVaultTransferData(data);
    if (!transfer || transfer.sourceActorUuid !== this.actor.uuid) {
      ui.notifications?.warn?.("Only Items already stored in this Vault can be discarded here.");
      return false;
    }

    const item = this.actor.items?.get?.(transfer.sourceItemId)
      ?? Array.from(this.actor.items ?? []).find(candidate => (
        candidate.id === transfer.sourceItemId || candidate.uuid === transfer.sourceItemUuid
      ));
    if (!item || !this.actor.deleteEmbeddedDocuments) {
      ui.notifications?.warn?.("The Vault Item could not be found.");
      return false;
    }

    await discardStoredInventoryItem(item, getGroupItemSelection(item, {}, { allowWholeStack: true }), { wholeStack: true });
    return false;
  }

  async _onVaultDrop(event, data, dropzone) {
    dropzone.classList.remove("is-drag-over");
    event.stopPropagation();

    if (!canManageVault(this)) {
      ui.notifications?.warn?.(vaultPermissionMessage("ownerOnly"));
      return false;
    }

    if (!getBastionState(this.actor).upgrades.includes("vault")) {
      ui.notifications?.warn?.("Install the Vault upgrade before storing items here.");
      return false;
    }

    if (!isItemDropData(data)) {
      ui.notifications?.warn?.("Drop an Item into the Vault grid.");
      return false;
    }

    if (data?.[MODULE_ID]?.cargoTransfer) {
      try {
        await transferVaultItemToActor(this.actor, data, {
          allowStorage: true,
          canReceive: (item, selection) => {
            if (!canManageVault(this) || !getBastionState(this.actor).upgrades.includes("vault")) return false;
            const incoming = item.toObject();
            incoming.system.quantity = selection.quantity;
            const vault = buildVaultData(this.actor.items);
            const slots = getVaultItemSlots(incoming);
            if (vault.used + slots <= vault.capacity) return true;
            ui.notifications?.warn?.(`The Vault has only ${vault.remaining} slot(s) remaining; this Item needs ${slots}.`);
            return false;
          },
        });
      } catch (error) {
        console.error(`${MODULE_ID} | Could not move cargo into the Vault`, error);
        ui.notifications?.error?.(error.message);
      }
      return false;
    }

    const droppedItem = await this._resolveDroppedItem(data);
    if (!droppedItem) {
      ui.notifications?.warn?.("The dropped Item could not be found.");
      return false;
    }

    if (droppedItem.parent?.uuid === this.actor.uuid) {
      ui.notifications?.info?.("That Item is already stored in this vault.");
      return false;
    }

    const sourceActor = droppedItem.parent?.documentName === "Actor"
      ? droppedItem.parent
      : null;
    if (sourceActor && !canManageActorItems(sourceActor)) {
      ui.notifications?.warn?.(vaultPermissionMessage("sourceOwnership"));
      return false;
    }

    const itemData = typeof droppedItem.toObject === "function"
      ? droppedItem.toObject()
      : (globalThis.foundry?.utils?.deepClone
        ? foundry.utils.deepClone(droppedItem)
        : JSON.parse(JSON.stringify(droppedItem)));
    if (!itemData || typeof itemData !== "object" || !itemData.type) {
      ui.notifications?.warn?.("The dropped data is not a usable Item.");
      return false;
    }

    delete itemData._id;
    delete itemData.id;

    const currentVault = buildVaultData(this.actor.items);
    const incomingSlots = getVaultItemSlots(itemData);
    if (currentVault.used + incomingSlots > currentVault.capacity) {
      ui.notifications?.warn?.(
        `The Vault has only ${currentVault.remaining} slot(s) remaining; this Item needs ${incomingSlots}.`
      );
      return false;
    }

    try {
      await transferStoredInventoryItem(this.actor, droppedItem,
        getGroupItemSelection(droppedItem, {}, { allowWholeStack: true }), { wholeStack: true });
    } catch (error) {
      console.error(`${MODULE_ID} | Could not move Item into bastion vault`, error);
      ui.notifications?.error?.("The Item could not be moved into the Vault.");
    }

    return false;
  }

  async _resolveDroppedItem(data) {
    if (!data) return null;

    const uuid = data.uuid ?? data.itemUuid ?? data.data?.uuid;
    if (uuid && typeof globalThis.fromUuid === "function") {
      try {
        const item = await globalThis.fromUuid(uuid);
        if (item?.documentName === "Item") return item;
      } catch (_error) {
        // Try the world-item and raw-data fallbacks below.
      }
    }

    if (!isItemDropData(data)) return null;

    const itemId = data.id ?? data._id ?? data.itemId ?? data.data?._id ?? data.data?.id;
    const worldItem = itemId ? game.items?.get?.(itemId) : null;
    if (worldItem) return worldItem;

    if (data.data && typeof data.data === "object") return data.data;
    if (data.system && typeof data === "object") return data;
    return null;
  }

  async _resolveDroppedActor(data) {
    if (!data) return null;

    if (data.uuid) {
      const actor = await resolveActorFromUuid(data.uuid);
      if (actor) return actor;
    }

    if (data.id && data.type === "Actor") {
      return game.actors?.get(data.id) ?? null;
    }

    return null;
  }
};

let MKBastionSheet;
function getBastionSheetClass() {
  const base = globalThis.foundry?.appv1?.sheets?.ActorSheet;
  if (typeof base === "function") MKBastionSheet ??= defineBastionSheet(base);
  return MKBastionSheet;
}
getBastionSheetClass();

export {
  createBastionActor,
  getBastionSheetClass,
  getBastionState,
  MKBastionSheet,
  rerenderOpenBastionSheets,
};
