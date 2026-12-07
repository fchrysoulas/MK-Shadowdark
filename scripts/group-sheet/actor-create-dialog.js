import { BASTION_ACTOR_TYPE } from "../bastion-sheet/constants.js";
import { createBastionActor } from "../bastion-sheet/sheet.js";
import { BOAT_ACTOR_TYPE, boatLabel } from "../boat-sheet/constants.js";
import { createGroupActor } from "./sheet.js";
import { getSettingValue } from "./group-settings.js";
const GROUP_ACTOR_DIALOG_TYPE = "Group";
const OBSOLETE_ACTOR_DIALOG_TYPES = new Set(["Base", "base"]);
let actorCreateDialogPatched = false;
function dialogLabel(name, fallback) {
  const key = `MK_SHADOWDARK.groupSheet.actorDialog.${name}`;
  const value = globalThis.game?.i18n?.localize?.(key);
  return value && value !== key ? value : fallback;
}
function isGroupSheetEnabled() { return getSettingValue("enableGroupActors", true) !== false; }

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;",
  }[character]));
}

function getActorDocumentTypes() {
  const typeSources = [
    globalThis.CONFIG?.Actor?.typeLabels,
    globalThis.CONFIG?.Actor?.dataModels,
    globalThis.game?.system?.documentTypes?.Actor,
    globalThis.game?.documentTypes?.Actor,
    globalThis.CONFIG?.Actor?.documentClass?.metadata?.types,
    globalThis.game?.system?.model?.Actor,
    globalThis.game?.system?.template?.Actor?.types,
  ];

  const types = [];
  for (const source of typeSources) {
    if (!source) continue;

    if (Array.isArray(source)) {
      types.push(...source);
    } else if (source instanceof Set) {
      types.push(...source);
    } else if (typeof source === "object") {
      types.push(...Object.keys(source));
    }
  }

  types.push("Player", "NPC");

  return [...new Set(types.filter(type => type && !OBSOLETE_ACTOR_DIALOG_TYPES.has(type)))];
}

function getActorTypeLabel(type) {
  if (type === GROUP_ACTOR_DIALOG_TYPE) return dialogLabel("groupType", "Group");
  if (type === BASTION_ACTOR_TYPE) return dialogLabel("bastionType", "Bastion");
  if (type === BOAT_ACTOR_TYPE) return boatLabel("type");

  const label = globalThis.CONFIG?.Actor?.typeLabels?.[type];
  if (label) return globalThis.game?.i18n?.localize?.(label) ?? type;

  const typeKey = `TYPES.Actor.${type}`;
  const localized = globalThis.game?.i18n?.localize?.(typeKey);
  return localized && localized !== typeKey ? localized : type;
}

function getDefaultActorName(type) {
  if (type === GROUP_ACTOR_DIALOG_TYPE) return dialogLabel("newGroup", "New Group");
  if (type === BASTION_ACTOR_TYPE) return dialogLabel("newBastion", "New Bastion");
  if (type === BOAT_ACTOR_TYPE) return boatLabel("newName");

  const typeLabel = getActorTypeLabel(type || "Actor") || "Actor";
  const localized = globalThis.game?.i18n?.format?.("DOCUMENT.New", { type: typeLabel });
  return localized && localized !== "DOCUMENT.New"
    ? localized
    : `New ${typeLabel}`;
}

function getActorCreationFormData(html) {
  const root = html?.[0] ?? html;
  const form = root?.querySelector?.("form");
  if (!form) return {};

  const FormDataExtendedClass = typeof FormDataExtended === "function"
    ? FormDataExtended
    : globalThis.FormDataExtended;

  if (FormDataExtendedClass) {
    return new FormDataExtendedClass(form).object;
  }

  return Object.fromEntries(new FormData(form).entries());
}

function getFolderId(folder) {
  if (!folder) return null;
  return typeof folder === "string" ? folder : folder.id ?? null;
}

function getActorFolderOptions(selectedFolder) {
  const selectedFolderId = getFolderId(selectedFolder);
  const folders = Array.from(globalThis.game?.folders ?? [])
    .filter(folder => folder.type === "Actor")
    .sort((a, b) => String(a.name).localeCompare(String(b.name)));

  if (!folders.length) return "";

  const options = folders.map(folder => `
    <option value="${escapeHtml(folder.id)}" ${folder.id === selectedFolderId ? "selected" : ""}>
      ${escapeHtml(folder.name)}
    </option>
  `).join("");

  return `
    <div class="form-group">
      <label>${escapeHtml(dialogLabel("folder", "Folder"))}</label>
      <select name="folder">
        <option value=""></option>
        ${options}
      </select>
    </div>
  `;
}

function shouldOfferGroupActorType() {
  return globalThis.game?.user?.isGM &&
    isGroupSheetEnabled();
}

function buildActorCreateDialogContent(data = {}) {
  const selectedType = data.type || getActorDocumentTypes()[0] || "Player";
  const typeOptions = [...new Set([
    ...getActorDocumentTypes(),
    GROUP_ACTOR_DIALOG_TYPE,
    BASTION_ACTOR_TYPE,
    BOAT_ACTOR_TYPE,
  ])]
    .map(type => `
      <option value="${escapeHtml(type)}" ${type === selectedType ? "selected" : ""}>
        ${escapeHtml(getActorTypeLabel(type))}
      </option>
    `)
    .join("");

  return `
    <form autocomplete="off">
      <div class="form-group">
        <label>${escapeHtml(dialogLabel("name", "Name"))}</label>
        <input type="text" name="name" value="${escapeHtml(data.name ?? "")}" autofocus>
      </div>
      <div class="form-group">
        <label>${escapeHtml(dialogLabel("type", "Type"))}</label>
        <select name="type">${typeOptions}</select>
      </div>
      ${getActorFolderOptions(data.folder)}
    </form>
  `;
}

async function handleActorCreateDialog(actorClass, data, html) {
  const formData = getActorCreationFormData(html);
  const actorType = formData.type || data.type || "Actor";
  const actorName = String(formData.name ?? "").trim()
    || String(data.name ?? "").trim()
    || getDefaultActorName(actorType);

  if (actorType === GROUP_ACTOR_DIALOG_TYPE) {
    return createGroupActor({
      name: actorName,
      folder: formData.folder || getFolderId(data.folder),
    });
  }

  if (actorType === BASTION_ACTOR_TYPE) {
    return createBastionActor({
      name: actorName,
      folder: formData.folder || getFolderId(data.folder),
    });
  }

  if (actorType === BOAT_ACTOR_TYPE) {
    const { createBoatActor } = await import("../boat-sheet/sheet.js");
    return createBoatActor({ name: actorName, folder: formData.folder || getFolderId(data.folder) });
  }

  const createData = globalThis.foundry.utils.mergeObject(globalThis.foundry.utils.deepClone(data), formData);
  createData.name = actorName;
  if (!createData.folder) delete createData.folder;

  return actorClass.create(createData, { renderSheet: true });
}

function patchActorCreateDialog() {
  if (actorCreateDialogPatched) return true;
  if (!globalThis.Actor?.createDialog || !globalThis.Dialog?.wait) return false;

  const originalCreateDialog = globalThis.Actor.createDialog;

  globalThis.Actor.createDialog = function patchedCreateDialog(data = {}, options = {}, ...args) {
    if (!shouldOfferGroupActorType(data)) {
      return originalCreateDialog.call(this, data, options, ...args);
    }

    const actorClass = this?.create ? this : globalThis.Actor;
    const actorLabel = globalThis.game?.i18n?.localize?.(actorClass.metadata?.label ?? "DOCUMENT.Actor") ?? "Actor";
    const localizedTitle = globalThis.game?.i18n?.format?.("DOCUMENT.Create", { type: actorLabel });
    const title = localizedTitle && localizedTitle !== "DOCUMENT.Create"
      ? localizedTitle : dialogLabel("createActor", "Create Actor");

    return globalThis.Dialog.wait({
      title,
      content: buildActorCreateDialogContent(data),
      buttons: {
        create: {
          icon: "<i class='fas fa-plus'></i>",
          label: title,
          callback: html => handleActorCreateDialog(actorClass, data, html),
        },
        cancel: {
          icon: "<i class='fas fa-times'></i>",
          label: dialogLabel("cancel", "Cancel"),
          callback: () => null,
        },
      },
      default: "create",
      close: () => null,
    }, options);
  };
  actorCreateDialogPatched = true;
  return true;
}


export { patchActorCreateDialog, buildActorCreateDialogContent, getDefaultActorName };
