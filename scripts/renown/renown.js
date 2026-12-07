import { onCharacterSheetRender } from "../libs/sheet-render-adapter.js";
import { getProfile } from "../group-sheet/encounters/helpers.js";
import { rollReaction } from "../group-sheet/encounters/resolver.js";
import {
  MODULE_ID, RENOWN_EVENTS, RENOWN_TIERS, renownRulesEnabled, isRenownCharacter,
  getRenown, getRenownTier, getRenownBonus, getStartingRenown, levelRenownUpdate
} from "../libs/renown-rules.js";

const queues = new WeakMap();
const localize = (key, data = {}) => globalThis.game?.i18n?.format?.(`MK_SHADOWDARK.renown.${key}`, data) ?? key;
const escape = value => String(value ?? "").replace(/[&<>"']/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
const canManage = actor => renownRulesEnabled() && isRenownCharacter(actor) && globalThis.game?.user?.isGM === true;

function queue(actor, callback) {
  const next = (queues.get(actor) ?? Promise.resolve()).catch(() => {}).then(callback);
  queues.set(actor, next);
  return next;
}

function prepareStartingRenown(actor) {
  if (!renownRulesEnabled() || !isRenownCharacter(actor)) return;
  // Duplicated characters keep their established score; enabling the rule never resets existing actors.
  if ((actor.getFlag?.(MODULE_ID, "renownInitialized") ?? actor.flags?.[MODULE_ID]?.renownInitialized)
    || actor._stats?.duplicateSource || actor._source?._stats?.duplicateSource) return;
  actor.updateSource?.({ "system.renown": getStartingRenown(actor), [`flags.${MODULE_ID}.renownInitialized`]: true });
}

function prepareLevelRenown(actor, change) {
  if (!renownRulesEnabled() || !isRenownCharacter(actor)) return;
  const value = levelRenownUpdate(actor, change);
  if (value === null) return;
  // preUpdateActor runs on the initiating client. Add the award to the same native update, not a second GM hook.
  if (change.system && typeof change.system === "object") change.system.renown = value;
  if (!change.system || Object.hasOwn(change, "system.renown")) change["system.renown"] = value;
}

async function adjustRenown(actor, eventId) {
  const event = RENOWN_EVENTS.find(entry => entry.id === eventId);
  if (!event || !canManage(actor)) return false;
  return queue(actor, async () => {
    if (!canManage(actor)) return false;
    const value = getRenown(actor) + event.delta;
    return Number.isSafeInteger(value) && Boolean(await actor.update({ "system.renown": value }));
  });
}

async function initializeRenown(actor) {
  if (!canManage(actor)) return false;
  return queue(actor, async () => {
    if (!canManage(actor)) return false;
    return Boolean(await actor.update({ "system.renown": getStartingRenown(actor), [`flags.${MODULE_ID}.renownInitialized`]: true }));
  });
}

function rulesContent(actor) {
  const tier = getRenownTier(getRenown(actor));
  return `<div class="mk-renown-rules"><p><strong>${escape(actor.name)}: ${getRenown(actor)} (${escape(localize("bonus", { bonus: tier.bonus }))})</strong></p>
    <p>${escape(localize(`tier.${tier.key}`))}</p><table><thead><tr><th>${escape(localize("score"))}</th><th>${escape(localize("benefits"))}</th></tr></thead><tbody>
    ${RENOWN_TIERS.map(row => `<tr><td>${escape(row.range)}</td><td>+${row.bonus}: ${escape(localize(`tier.${row.key}`))}</td></tr>`).join("")}</tbody></table>
    <p>${escape(localize("startingRule"))}</p><p>${escape(localize("reactionRule"))}</p>
    ${canManage(actor) ? `<label>${escape(localize("eventLabel"))}<select name="renownEvent">${RENOWN_EVENTS.map(event => `<option value="${event.id}">${event.delta > 0 ? "+1" : "−1"}: ${escape(localize(`event.${event.id}`))}</option>`).join("")}</select></label>` : ""}</div>`;
}

async function promptReactionOptions(current = {}, fixedActor = null) {
  const DialogV2 = globalThis.foundry?.applications?.api?.DialogV2;
  if (!renownRulesEnabled() || typeof DialogV2?.wait !== "function") return null;
  const actors = fixedActor ? [fixedActor] : Array.from(game.actors ?? []).filter(actor => isRenownCharacter(actor) && actor.visible !== false);
  const selected = current.reactionActorUuid || fixedActor?.uuid;
  return DialogV2.wait({
    window: { title: localize("reactionTitle") }, classes: ["mk-renown-dialog"],
    content: `<label>${escape(localize("character"))}<select name="reactionActorUuid">${actors.map(actor => `<option value="${escape(actor.uuid)}"${actor.uuid === selected ? " selected" : ""}>${escape(actor.name)} (+${getRenownBonus(actor)})</option>`).join("")}</select></label>
      <label><input type="checkbox" name="reactionRecognized"${current.reactionRecognized === true ? " checked" : ""}>${escape(localize("recognized"))}</label>
      <label><input type="checkbox" name="addReactionCha"${current.addReactionCha === true ? " checked" : ""}>${escape(localize("addCha"))}</label><p>${escape(localize("reactionRule"))}</p>`,
    buttons: [{ action: "roll", label: localize("rollReaction"), callback: (_event, button) => ({
      reactionActorUuid: button.form.elements.reactionActorUuid?.value ?? "",
      reactionRecognized: button.form.elements.reactionRecognized?.checked === true,
      addReactionCha: button.form.elements.addReactionCha?.checked === true
    }) }, { action: "cancel", label: localize("close"), callback: () => null }],
    rejectClose: false, close: () => null
  });
}

async function rollRenownReaction(actor) {
  if (!renownRulesEnabled() || !isRenownCharacter(actor) || !(actor.isOwner || game.user?.isGM)) return false;
  const options = await promptReactionOptions({}, actor);
  if (!options || !renownRulesEnabled() || !(actor.isOwner || game.user?.isGM)) return false;
  let dice;
  const result = await rollReaction(getProfile().data, { metadata: {} }, { ...options, onReactionRoll: roll => { dice = roll; } });
  if (!dice?.toMessage) return false;
  await dice.toMessage({
    speaker: globalThis.ChatMessage?.getSpeaker?.({ actor }), content: await dice.render(),
    flavor: `<div class="mk-renown-reaction"><strong>${escape(localize("reactionTitle"))}: ${escape(result.label)}</strong><p>${escape(actor.name)} · ${escape(localize("bonus", { bonus: result.renownBonus }))}${result.recognized ? ` · ${escape(localize("recognized"))}` : ""}</p>${result.naturalHostile ? `<p>${escape(localize("doubleOnes"))}</p>` : ""}</div>`,
    flags: { [MODULE_ID]: { renownReaction: { actorUuid: actor.uuid, recognized: result.recognized, bonus: result.renownBonus, naturalHostile: result.naturalHostile } } }
  });
  return true;
}

async function openRenown(actor) {
  const DialogV2 = globalThis.foundry?.applications?.api?.DialogV2;
  if (!renownRulesEnabled() || !isRenownCharacter(actor) || typeof DialogV2?.wait !== "function") return;
  const buttons = [];
  if (canManage(actor)) {
    buttons.push({ action: "carousing", label: localize("carousing"), callback: async () => {
      const { openCarousingMenu } = await import("../carousing/carousing.js");
      return openCarousingMenu(actor);
    } });
    buttons.push({ action: "event", label: localize("recordEvent"), callback: (_event, button) => adjustRenown(actor, button.form.elements.renownEvent?.value) });
    buttons.push({ action: "initialize", label: localize("initialize"), callback: async () => {
      const confirmed = await DialogV2.confirm({ window: { title: localize("initialize") }, content: `<p>${escape(localize("initializeConfirm", { current: getRenown(actor), starting: getStartingRenown(actor) }))}</p>`, rejectClose: false });
      if (confirmed) await initializeRenown(actor);
    } });
  }
  if (actor.isOwner || game.user?.isGM) buttons.push({ action: "reaction", label: localize("rollReaction"), callback: () => rollRenownReaction(actor) });
  buttons.push({ action: "close", label: localize("close") });
  return DialogV2.wait({ window: { title: localize("title") }, position: { width: 620 }, classes: ["mk-renown-dialog"], content: rulesContent(actor), buttons, rejectClose: false });
}

function renderRenown(app, html) {
  const root = html?.[0] ?? html;
  if (!root?.querySelectorAll) return;
  for (const old of root.querySelectorAll(".mk-renown-bonus")) old.remove();
  const actor = app?.actor ?? app?.object;
  if (!renownRulesEnabled() || !isRenownCharacter(actor)) return;
  const headers = new Set();
  for (const input of root.querySelectorAll('[name="system.renown"]')) {
    const box = input.closest(".SD-box, .mk-dashboard-stat");
    const header = box?.querySelector(".header, .mk-dashboard-stat-label");
    if (header) headers.add(header);
  }
  // The companion's observer view intentionally has no editable input.
  const dashboardHeader = root.querySelector(".mk-dashboard-stat.tone-renown .mk-dashboard-stat-label");
  if (dashboardHeader) headers.add(dashboardHeader);
  for (const header of headers) {
    const button = header.ownerDocument.createElement("button");
    button.type = "button"; button.className = "mk-renown-bonus";
    button.textContent = `+${getRenownBonus(actor)}`;
    button.title = localize("headerHint", { bonus: getRenownBonus(actor) });
    button.setAttribute("aria-label", button.title);
    button.addEventListener("click", event => { event.preventDefault(); event.stopPropagation(); void openRenown(actor).catch(reportError); });
    header.append(button);
  }
}

function reportError(error) {
  console.error(`${MODULE_ID} | Renown`, error);
  globalThis.ui?.notifications?.error?.(localize("failed"));
}

function refreshRenownSheets() {
  const applications = new Set(Object.values(globalThis.ui?.windows ?? {}));
  for (const actor of game.actors ?? []) for (const app of Object.values(actor.apps ?? {})) applications.add(app);
  for (const app of applications) if (isRenownCharacter(app?.actor ?? app?.object)) app.render?.(false);
}

onCharacterSheetRender("Renown", renderRenown, { priority: 16 });
globalThis.Hooks?.on?.("preCreateActor", prepareStartingRenown);
globalThis.Hooks?.on?.("preUpdateActor", prepareLevelRenown);
globalThis.Hooks?.once?.("ready", () => {
  const module = game.modules?.get?.(MODULE_ID);
  if (module) {
    module.api ??= {};
    module.api.renown = {
      isEnabled: renownRulesEnabled, get: getRenown, getBonus: getRenownBonus,
      getTier: actor => getRenownTier(getRenown(actor)), adjust: adjustRenown, initialize: initializeRenown,
      open: openRenown, rollReaction: rollRenownReaction, promptReactionOptions, refresh: refreshRenownSheets
    };
  }
});

export { prepareStartingRenown, prepareLevelRenown, adjustRenown, initializeRenown, renderRenown, rulesContent, promptReactionOptions, rollRenownReaction, openRenown };
