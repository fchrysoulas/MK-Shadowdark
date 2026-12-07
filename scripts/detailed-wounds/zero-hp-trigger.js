import { confirmGmDialog } from "../libs/dialog-v2.js";

const MODULE_ID = "mk-shadowdark";
const PROMPT_FLAG = "scarPrompt";
const previousHp = new Map();
const HP_PATHS = ["system.attributes.hp.value", "delta.system.attributes.hp.value", "actorData.system.attributes.hp.value"];

function valueAt(source, path) {
  return source?.[path] ?? path.split(".").reduce((value, key) => value?.[key], source);
}
function changedHp(change) {
  for (const path of HP_PATHS) {
    const raw = valueAt(change, path);
    if (raw !== null && raw !== undefined && Number.isFinite(Number(raw))) return Number(raw);
  }
  return null;
}
function currentHp(actor) {
  const raw = actor?.system?.attributes?.hp?.value;
  return raw !== null && raw !== undefined && Number.isFinite(Number(raw)) ? Number(raw) : null;
}
function actorKey(actor) { return actor?.uuid ?? actor; }
function isPlayerActor(actor) { return actor?.documentName === "Actor" && actor.type === "Player"; }
function isAuthority() {
  const activeGms = (game.users ?? []).filter(user => user.active && user.isGM)
    .sort((left, right) => String(left.id).localeCompare(String(right.id)));
  return activeGms[0] ? game.user?.id === activeGms[0].id : game.user?.isGM === true;
}
function isEnabled() {
  if (game.system?.id !== "shadowdark") return false;
  try { return game.settings.get(MODULE_ID, "detailedWoundsEnabled") !== false; } catch (_error) { return true; }
}
function rememberHp(actor) {
  if (isPlayerActor(actor)) previousHp.set(actorKey(actor), currentHp(actor));
}
function capturePreviousHp(actor, change, options = {}) {
  if (!isPlayerActor(actor) || changedHp(change) === null) return;
  options.mkScarHpBefore = currentHp(actor);
  options.mkScarDropId = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
  if (!previousHp.has(actorKey(actor))) rememberHp(actor);
}

async function requestScarRoll(actor, dropId) {
  const wounds = game.modules.get(MODULE_ID)?.api?.wounds;
  if (!wounds?.withUpdate || !isPlayerActor(actor) || !isAuthority() || !isEnabled()) return false;
  const id = dropId ?? globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
  const claimed = await wounds.withUpdate(actor, async () => {
    if (!isAuthority() || !isEnabled() || currentHp(actor) !== 0 || actor.getFlag(MODULE_ID, PROMPT_FLAG)?.id === id) return false;
    await actor.setFlag(MODULE_ID, PROMPT_FLAG, { id, state: "pending" });
    return true;
  });
  if (!claimed || !isAuthority()) return false;
  const escapedName = String(actor.name ?? "Character").replace(/[&<>"']/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
  // Never hold the actor's mutation queue open while waiting for a dialog.
  const confirmed = await confirmGmDialog({
    title: "Roll for a Scar",
    content: `<p><strong>${escapedName}</strong> has reached 0 HP. Roll on the scar table?</p>`,
    yes: { label: "Roll Scar", icon: "fa-solid fa-dice-d10" },
    no: { label: "Not Now" }, rejectClose: false, defaultYes: false
  });
  const rollClaimed = await wounds.withUpdate(actor, async () => {
    if (!isAuthority() || !isEnabled() || currentHp(actor) !== 0) return false;
    const prompt = actor.getFlag(MODULE_ID, PROMPT_FLAG);
    if (prompt?.id !== id || prompt.state !== "pending") return false;
    await actor.setFlag(MODULE_ID, PROMPT_FLAG, { id, state: confirmed === true ? "rolling" : "dismissed" });
    return confirmed === true;
  });
  if (!rollClaimed || !isAuthority()) return false;
  const result = await wounds.rollRandom(actor, { guard: () => isAuthority() && isEnabled() && currentHp(actor) === 0 && actor.getFlag(MODULE_ID, PROMPT_FLAG)?.id === id });
  if (!result) return false;
  await wounds.withUpdate(actor, async () => {
    if (isAuthority() && actor.getFlag(MODULE_ID, PROMPT_FLAG)?.id === id) await actor.setFlag(MODULE_ID, PROMPT_FLAG, { id, state: "rolled" });
  });
  return true;
}

async function handleHpUpdate(actor, change, options = {}) {
  if (!isPlayerActor(actor) || changedHp(change) === null) return false;
  const key = actorKey(actor);
  const before = previousHp.has(key) ? previousHp.get(key) : options.mkScarHpBefore;
  const after = currentHp(actor);
  previousHp.set(key, after);
  if (!(before > 0) || after !== 0 || !isEnabled() || !isAuthority()) return false;
  return requestScarRoll(actor, options.mkScarDropId);
}

function safelyHandleHpUpdate(actor, change, options) {
  return handleHpUpdate(actor, change, options).catch(error => {
    console.error(`${MODULE_ID} | Scar prompt failed`, error);
    globalThis.ui?.notifications?.error?.("The scar prompt could not finish. Use Roll Scar in the injury list.");
    return false;
  });
}

Hooks.once("ready", () => {
  for (const actor of game.actors ?? []) rememberHp(actor);
  for (const scene of game.scenes ?? []) for (const token of scene.tokens ?? []) rememberHp(token.actor);
});
Hooks.on("createActor", rememberHp);
Hooks.on("createToken", token => rememberHp(token.actor));
Hooks.on("preUpdateActor", capturePreviousHp);
Hooks.on("updateActor", safelyHandleHpUpdate);
Hooks.on("preUpdateToken", (token, change, options) => capturePreviousHp(token.actor, change, options));
Hooks.on("updateToken", (token, change, options) => safelyHandleHpUpdate(token.actor, change, options));
Hooks.on("deleteActor", actor => previousHp.delete(actorKey(actor)));
Hooks.on("deleteToken", token => { if (!token.actorLink) previousHp.delete(actorKey(token.actor)); });

export { capturePreviousHp, changedHp, handleHpUpdate, rememberHp, requestScarRoll };
