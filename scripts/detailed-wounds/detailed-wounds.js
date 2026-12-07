import { onCharacterSheetRender } from "../libs/sheet-render-adapter.js";
import { WOUND_MIGRATION_VERSION, WOUND_LOCATION_RULES, WOUND_ROLL_TABLE, getWoundOutcome, getWoundResultForRoll } from "./detailed-wounds-migration.js";
import { injuryOutcome, newInjuryId, normalizeInjuryListData, writeInjuryListData } from "./injury-list-core.js";

(() => {
  const MODULE_ID = "mk-shadowdark";
  const FLAG_KEY = "detailedWounds";
  const EFFECT_FLAG = "woundPenalties";
  const SCAR_COUNT_FLAG = "scarCount";
  const SETTING_MIGRATION_VERSION = "detailedWoundsMigrationVersion";
  const woundsWindows = new Map();
  const woundUpdateQueues = new WeakMap();
  const LOP_RESULTS = [
    { label: "Leg", locations: ["rightLeg", "leftLeg"], severityRoll: 10, absent: ["lostLeg"] },
    { label: "Arm", locations: ["rightArm", "leftArm"], severityRoll: 10, absent: ["lostArm"] },
    { label: "Foot", locations: ["rightLeg", "leftLeg"], severityRoll: 9, absent: ["lostFoot", "lostLeg"] },
    { label: "Hand", locations: ["rightArm", "leftArm"], severityRoll: 11, absent: ["lostHand", "lostArm"] }
  ];
  const MANUAL_LOSSES = {
    lostLeg: { limbRoll: 1, severityRoll: 10 }, lostArm: { limbRoll: 2, severityRoll: 10 },
    lostFoot: { limbRoll: 3, severityRoll: 9 }, lostHand: { limbRoll: 4, severityRoll: 9 },
    lostFingers: { limbRoll: 4, severityRoll: 11 }
  };
  const isPlayerActor = actor => actor?.documentName === "Actor" && actor.type === "Player";
  const normalizeData = raw => normalizeInjuryListData(raw);
  const readData = actor => normalizeData(actor.getFlag(MODULE_ID, FLAG_KEY));
  const locationLabel = (key, limbRoll) => limbRoll && /^(right|left)/.test(key)
    ? `${key.startsWith("right") ? "Right" : "Left"} ${LOP_RESULTS[limbRoll - 1].label}`
    : WOUND_LOCATION_RULES.find(location => location.key === key)?.label ?? "Unknown location";
  const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);

  function getSetting(key, fallback) {
    try { return game.settings.get(MODULE_ID, key) ?? fallback; } catch (_error) { return fallback; }
  }
  function canManage(actor) {
    return isPlayerActor(actor) && game.user?.isGM && game.system?.id === "shadowdark" && getSetting("detailedWoundsEnabled", true);
  }
  function getScarCount(actor) {
    if (!isPlayerActor(actor)) return 0;
    const count = Math.floor(Number(actor.getFlag(MODULE_ID, SCAR_COUNT_FLAG)));
    return Number.isFinite(count) ? Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, count)) : 0;
  }
  function setScarCount(actor, count) {
    return queueWoundUpdate(actor, async () => {
      if (!canManage(actor) || !Number.isSafeInteger(count) || count < 0) return false;
      await actor.setFlag(MODULE_ID, SCAR_COUNT_FLAG, count);
      refresh(actor);
      return true;
    });
  }
  function manualDefinitions() {
    const choices = new Map();
    for (const row of WOUND_ROLL_TABLE) {
      if (["scar", "lop", "instantDeath"].includes(row.outcome.key)) continue;
      choices.set(row.outcome.key, { key: row.outcome.key, label: row.outcome.label, severityRoll: row.severityRoll, permanent: row.outcome.permanent === true });
    }
    for (const [key, loss] of Object.entries(MANUAL_LOSSES)) {
      const location = LOP_RESULTS[loss.limbRoll - 1].locations[0];
      choices.set(key, { key, label: getWoundOutcome(location, loss.severityRoll).label, severityRoll: loss.severityRoll, permanent: true });
    }
    return [...choices.values()];
  }
  function manualLocations(actor, key) {
    const data = readData(actor);
    const type = MANUAL_LOSSES[key];
    const rolls = type ? [type.limbRoll] : ["severedTendon", "tornMuscle"].includes(key) ? [1, 2, 3, 4] : [];
    if (rolls.length) return rolls.flatMap(limbRoll => LOP_RESULTS[limbRoll - 1].locations
      .filter(location => !data.injuries.some(injury => injury.location === location && LOP_RESULTS[limbRoll - 1].absent.includes(injuryOutcome(injury)?.key)))
      .map(location => ({ value: `${location}:${limbRoll}`, location, limbRoll, label: locationLabel(location, limbRoll) })));
    return [...new Set(WOUND_ROLL_TABLE.filter(row => row.outcome.key === key).map(row => row.location))]
      .filter(Boolean).map(location => ({ value: location, location, label: locationLabel(location) }));
  }
  function isMigrationAuthority() {
    const activeGms = (game.users ?? []).filter(user => user.active && user.isGM).sort((left, right) => String(left.id).localeCompare(String(right.id)));
    return activeGms[0] ? game.user?.id === activeGms[0].id : game.user?.isGM === true;
  }
  const { ApplicationV2, HandlebarsApplicationMixin } = globalThis.foundry?.applications?.api ?? {};
  const WoundsApplicationBase = ApplicationV2 && HandlebarsApplicationMixin ? HandlebarsApplicationMixin(ApplicationV2) : class {};
  class DetailedWoundsApplication extends WoundsApplicationBase {
    static DEFAULT_OPTIONS = { classes: ["mk-wounds-window"], position: { width: 580, height: 480 }, window: { icon: "fa-solid fa-droplet", resizable: true } };
    static PARTS = { main: { template: `modules/${MODULE_ID}/templates/detailed-wounds.hbs`, scrollable: [".mk-wounds-list"] } };
    constructor(actor, options = {}) {
      super({ ...options, id: `mk-detailed-wounds-${actor.id}`, window: { ...options.window, title: `Wounds - ${actor.name}` } });
      this.actor = actor;
    }
    async _prepareContext(options) {
      const context = await super._prepareContext?.(options) ?? {};
      return { ...context, woundsHtml: renderWoundsHtml(this.actor) };
    }
    _onRender(context, options) { super._onRender?.(context, options); bindListControls(this.actor, this.element); }
    async close(options = {}) { woundsWindows.delete(this.actor.uuid); return super.close(options); }
  }
  function refresh(actor) {
    actor.sheet?.render?.(false);
    woundsWindows.get(actor.uuid)?.render?.({ force: true });
  }
  function openWoundsApplication(actor) {
    if (!isPlayerActor(actor)) return null;
    if (!ApplicationV2 || !HandlebarsApplicationMixin) {
      globalThis.ui?.notifications?.error?.("Foundry ApplicationV2 is unavailable; the injury list cannot open.");
      return null;
    }
    let application = woundsWindows.get(actor.uuid);
    if (!application) { application = new DetailedWoundsApplication(actor); woundsWindows.set(actor.uuid, application); }
    application.render({ force: true });
    return application;
  }
  function formatWoundDetails(injury) {
    const outcome = injuryOutcome(injury);
    let details = outcome?.consequence ?? `${injury.status} (legacy injury)`;
    if (outcome?.maxHpPenaltyFormula && injury.maxHpPenalty > 0) details = details.replace(outcome.maxHpPenaltyFormula, String(injury.maxHpPenalty));
    if (injury.lopRoll) details += ` Lop roll: ${injury.lopRoll} (${LOP_RESULTS[injury.lopRoll - 1]?.label ?? "Limb"}).`;
    if (injury.limbRoll) details += injury.manual ? ` Limb: ${LOP_RESULTS[injury.limbRoll - 1].label}.` : ` Limb roll: ${injury.limbRoll} (${LOP_RESULTS[injury.limbRoll - 1].label}).`;
    if (injury.fingerLossRoll) details += ` Finger-loss roll: ${injury.fingerLossRoll}.`;
    if (outcome?.key === "lostFingers" && injury.fingersLost) details += ` ${injury.fingersLost} of 4 fingers lost on this hand.`;
    if (outcome?.key === "lostHand" && injury.fingersLost === 4) details += " All 4 fingers are lost; the hand is lopped off.";
    if (outcome?.durationFormula && injury.durationValue > 0) details += ` ${injury.durationValue} ${outcome.durationUnit} remaining.`;
    return details;
  }
  function renderWoundsHtml(actor) {
    const editable = canManage(actor);
    const scars = getScarCount(actor);
    const options = manualDefinitions();
    const group = permanent => options.filter(option => option.permanent === permanent)
      .map(option => `<option value="${escapeHtml(option.key)}">${escapeHtml(option.label)}</option>`).join("");
    const tools = editable ? `<div class="mk-wounds-tools">
      <div class="mk-wounds-scar-controls"><label>Scars <input type="number" min="0" step="1" max="${Number.MAX_SAFE_INTEGER}" value="${scars}" data-scar-count aria-label="Scar count"></label><button type="button" data-action="save-scars">Save</button><button type="button" data-action="reset-scars">Reset</button></div>
      <div class="mk-wounds-manual-controls"><label>Wound <select data-manual-wound><option value="">Choose a wound...</option><optgroup label="Enduring wounds">${group(true)}</optgroup><optgroup label="Other wounds">${group(false)}</optgroup></select></label>
      <label>Location <select data-manual-location disabled></select></label>
      <label data-manual-fingers-field hidden>Fingers lost <input type="number" min="1" max="4" step="1" value="1" data-manual-fingers></label>
      <button type="button" data-action="add-wound" disabled>Add Wound</button></div></div>`
      : `<p class="mk-wounds-scar-total">Scars: <strong>${scars}</strong></p>`;
    const rows = readData(actor).injuries.map(injury => `
      <li class="mk-wounds-list-entry status-${escapeHtml(injury.status)}" data-injury-id="${escapeHtml(injury.id)}">
        <div><strong>${escapeHtml(injuryOutcome(injury)?.label ?? "Legacy Injury")}</strong>
        <p><b>${escapeHtml(locationLabel(injury.location, injury.limbRoll))}.</b> ${escapeHtml(formatWoundDetails(injury))}</p></div>
        ${editable ? `<button type="button" class="mk-wounds-remove" data-remove-injury="${escapeHtml(injury.id)}" aria-label="Remove ${escapeHtml(injuryOutcome(injury)?.label ?? "injury")}" title="Remove injury"><i class="fa-solid fa-trash" aria-hidden="true"></i></button>` : ""}
      </li>`).join("");
    return `<section class="mk-wounds-shell">${tools}<header class="mk-wounds-header SD-banner"><button type="button" data-action="roll-random-wound"${editable ? "" : " disabled"}><i class="fa-solid fa-dice-d10" aria-hidden="true"></i> Roll Scar <small>1d100</small></button></header><ul class="mk-wounds-list">${rows || '<li class="mk-wounds-empty">No active injuries</li>'}</ul></section>`;
  }
  function renderWoundsSummaryHtml(actor) {
    const count = readData(actor).injuries.length;
    return `<div class="header mk-wounds-summary-header"><label>Wounds</label><i class="fa-solid fa-up-right-from-square" aria-hidden="true"></i></div><div class="content mk-wounds-summary-counters"><div><small>Scars</small><span class="mk-wounds-summary-count" data-count="scars">${getScarCount(actor)}</span></div><div><small>Wounds</small><span class="mk-wounds-summary-count" data-count="wounds">${count}</span></div></div>`;
  }
  function injectWoundsSummary(app, html) {
    if (game.system?.id !== "shadowdark" || !getSetting("detailedWoundsEnabled", true)) return;
    const actor = app?.actor ?? app?.object;
    if (!isPlayerActor(actor)) return;
    const root = html?.[0] ?? html;
    const sheet = root?.matches?.("form") ? root : root?.querySelector?.("form") ?? root;
    const statsBox = sheet?.querySelector?.(".tab-abilities .ability-score")?.closest?.(".SD-box");
    if (!statsBox) return;
    statsBox.parentElement?.querySelector(":scope > .mk-wounds-summary")?.remove();
    const summary = document.createElement("section");
    summary.className = "SD-box grid-colspan-2 mk-wounds-summary";
    summary.tabIndex = 0;
    summary.setAttribute("role", "button");
    summary.setAttribute("aria-label", `Open wounds for ${actor.name}`);
    summary.innerHTML = renderWoundsSummaryHtml(actor);
    statsBox.insertAdjacentElement("afterend", summary);
    summary.addEventListener("click", event => { event.preventDefault(); openWoundsApplication(actor); });
    summary.addEventListener("keydown", event => { if (["Enter", " "].includes(event.key)) { event.preventDefault(); openWoundsApplication(actor); } });
  }
  onCharacterSheetRender("Detailed Wounds", (app, html) => {
    try { injectWoundsSummary(app, html); } catch (error) { console.error(`${MODULE_ID} | Detailed Wounds | render error`, error); }
  }, { priority: 30 });
  Hooks.on("updateActor", (actor, change) => {
    if (!isPlayerActor(actor)) return;
    const scope = change?.flags?.[MODULE_ID];
    const changed = scope && (Object.hasOwn(scope, FLAG_KEY) || Object.hasOwn(scope, SCAR_COUNT_FLAG))
      || Object.keys(change ?? {}).some(key => [FLAG_KEY, SCAR_COUNT_FLAG].some(flag => key === `flags.${MODULE_ID}.${flag}` || key.startsWith(`flags.${MODULE_ID}.${flag}.`)));
    if (changed) woundsWindows.get(actor.uuid)?.render?.({ force: true });
  });
  function bindListControls(actor, element) {
    if (!canManage(actor)) return;
    const root = element?.[0] ?? element;
    const run = async (button, action) => {
      button.disabled = true;
      try { await action(); } catch (error) {
        console.error(`${MODULE_ID} | Wound edit failed`, error);
        globalThis.ui?.notifications?.error?.("The wound change could not be saved.");
      } finally { button.disabled = false; }
    };
    root.querySelector("[data-action='save-scars']")?.addEventListener("click", event => {
      event.preventDefault();
      const count = root.querySelector("[data-scar-count]").valueAsNumber;
      if (!Number.isSafeInteger(count) || count < 0) return globalThis.ui?.notifications?.warn?.("Enter a whole scar count of 0 or more.");
      void run(event.currentTarget, () => setScarCount(actor, count));
    });
    root.querySelector("[data-action='reset-scars']")?.addEventListener("click", event => {
      event.preventDefault(); void run(event.currentTarget, () => setScarCount(actor, 0));
    });
    const woundSelect = root.querySelector("[data-manual-wound]");
    const locationSelect = root.querySelector("[data-manual-location]");
    const addButton = root.querySelector("[data-action='add-wound']");
    woundSelect?.addEventListener("change", () => {
      const choices = manualLocations(actor, woundSelect.value);
      locationSelect.innerHTML = choices.map(choice => `<option value="${escapeHtml(choice.value)}">${escapeHtml(choice.label)}</option>`).join("");
      locationSelect.disabled = choices.length <= 1;
      root.querySelector("[data-manual-fingers-field]").hidden = woundSelect.value !== "lostFingers";
      addButton.disabled = !choices.length;
    });
    addButton?.addEventListener("click", event => {
      event.preventDefault();
      const choice = manualLocations(actor, woundSelect.value).find(location => location.value === locationSelect.value);
      if (!choice) return;
      const fingersLost = root.querySelector("[data-manual-fingers]").valueAsNumber;
      void run(event.currentTarget, async () => {
        if (!await addManualWound(actor, woundSelect.value, { ...choice, fingersLost })) globalThis.ui?.notifications?.warn?.("That wound cannot be added to the selected location.");
      });
    });
    root.querySelector("[data-action='roll-random-wound']")?.addEventListener("click", async event => {
      event.preventDefault();
      const button = event.currentTarget;
      button.disabled = true;
      try { await rollRandomWound(actor); } finally { button.disabled = false; }
    });
    for (const button of root.querySelectorAll("[data-remove-injury]")) button.addEventListener("click", event => {
      event.preventDefault(); void removeInjury(actor, button.dataset.removeInjury);
    });
  }
  function queueWoundUpdate(actor, update) {
    if (!isPlayerActor(actor)) return Promise.resolve(null);
    const previous = woundUpdateQueues.get(actor) ?? Promise.resolve();
    const pending = previous.catch(() => {}).then(update);
    woundUpdateQueues.set(actor, pending);
    const clear = () => { if (woundUpdateQueues.get(actor) === pending) woundUpdateQueues.delete(actor); };
    pending.then(clear, clear);
    return pending;
  }
  async function createInjury(location, severityRoll) {
    const outcome = getWoundOutcome(location, severityRoll);
    const injury = { id: newInjuryId(), location, status: outcome.status, severityRoll, resultKey: outcome.key };
    if (outcome.maxHpPenaltyFormula) {
      const penaltyRoll = await new Roll(outcome.maxHpPenaltyFormula).evaluate();
      injury.maxHpPenalty = Math.min(4, Math.max(1, Math.floor(Number(penaltyRoll.total) || 1)));
    }
    if (outcome.durationFormula) {
      const roll = await new Roll(outcome.durationFormula).evaluate();
      injury.durationValue = Number(roll.total) || 0;
      if (outcome.durationUnit === "rounds" && game.combat?.id && Number(game.combat.round) > 0) {
        injury.roundCombatId = game.combat.id;
        injury.roundProcessed = Math.floor(Number(game.combat.round));
      }
    }
    return injury;
  }
  async function selectLimb(data) {
    const limbRoll = await new Roll("1d4").evaluate();
    const total = Math.min(4, Math.max(1, Math.floor(Number(limbRoll.total) || 1)));
    const selection = LOP_RESULTS[total - 1];
    const available = selection.locations.filter(location => !data.injuries.some(injury => injury.location === location && selection.absent.includes(injuryOutcome(injury)?.key)));
    if (!available.length) return { limbRoll: total, unavailable: true };
    let location = available[0];
    if (available.length > 1) {
      const sideRoll = await new Roll("1d2").evaluate();
      location = available[Math.min(2, Math.max(1, Math.floor(Number(sideRoll.total) || 1))) - 1];
    }
    return { limbRoll: total, location, selection };
  }
  async function applyLimbInjury(data, result) {
    const selected = await selectLimb(data);
    if (selected.unavailable) return selected;
    const injury = await createInjury(selected.location, result.severityRoll);
    injury.limbRoll = selected.limbRoll;
    return { injury, location: selected.location };
  }
  async function applyLop(data) {
    const selected = await selectLimb(data);
    const lopRoll = selected.limbRoll;
    if (selected.unavailable) return { lopRoll, unavailable: true };
    const { location, selection } = selected;
    const injury = await createInjury(location, selection.severityRoll);
    injury.lopRoll = lopRoll;
    if (lopRoll === 4) {
      const fingerRoll = await new Roll("1d4").evaluate();
      const fingerLossRoll = Math.min(4, Math.max(1, Math.floor(Number(fingerRoll.total) || 1)));
      const previous = data.injuries.find(entry => entry.location === location && entry.resultKey === "lostFingers");
      injury.fingersLost = Math.min(4, (Number(previous?.fingersLost) || 0) + fingerLossRoll);
      injury.fingerLossRoll = fingerLossRoll;
      if (previous) { injury.id = previous.id; data.injuries = data.injuries.filter(entry => entry.id !== previous.id); }
      if (injury.fingersLost === 4) Object.assign(injury, { severityRoll: 9, resultKey: "lostHand" });
    }
    const subsumed = lopRoll === 2 ? ["lostFingers", "lostHand"] : lopRoll === 1 ? ["lostFoot"] : [];
    data.injuries = data.injuries.filter(entry => entry.location !== location || !subsumed.includes(entry.resultKey));
    return { injury, location };
  }
  function rollRandomWound(actor, { guard = () => true } = {}) {
    if (!canManage(actor)) return Promise.resolve(null);
    return queueWoundUpdate(actor, async () => {
      if (!canManage(actor) || !guard()) return null;
      // Shadowdark's configured Roll class supplies the layout expected by its
      // chat CSS; the base Roll template can leave only the formula visible.
      const roll = Roll.create("1d100");
      setWoundDieAppearance(roll);
      await roll.evaluate();
      const rollTotal = Math.min(100, Math.max(1, Math.floor(Number(roll.total) || 1)));
      const result = getWoundResultForRoll(rollTotal);
      const data = readData(actor);
      const applied = result.outcome.key === "lop" ? await applyLop(data)
        : ["severedTendon", "tornMuscle"].includes(result.outcome.key) ? await applyLimbInjury(data, result) : result.location
        ? { injury: await createInjury(result.location, result.severityRoll), location: result.location } : {};
      if (!canManage(actor) || !guard()) return null;
      if (applied.injury) {
        data.injuries.push(applied.injury);
        await writeInjuryListData(actor, data);
        await syncWoundPenaltyEffect(actor, data);
        const outcome = injuryOutcome(applied.injury);
        if (outcome?.prone) await applyConfiguredStatus(actor, "prone");
        if (outcome?.fatal) await applyConfiguredStatus(actor, "dead");
        refresh(actor);
      } else if (result.outcome.key === "scar") {
        await actor.setFlag(MODULE_ID, SCAR_COUNT_FLAG, Math.min(Number.MAX_SAFE_INTEGER, getScarCount(actor) + 1));
        refresh(actor);
      }
      const description = applied.unavailable ? `No eligible limb remains (${applied.lopRoll ? "Lop" : "Limb"} roll ${applied.lopRoll ?? applied.limbRoll}).` : applied.injury
        ? `${locationLabel(applied.location, applied.injury.limbRoll)}. ${formatWoundDetails(applied.injury)}` : result.outcome.consequence;
      const label = applied.injury ? injuryOutcome(applied.injury)?.label : result.outcome.label;
      const content = await roll.render();
      await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), content, flavor: `Scar Roll: ${escapeHtml(actor.name)} - ${rollTotal}: ${escapeHtml(label)}. ${escapeHtml(description)}` }, { rollMode: globalThis.CONST?.DICE_ROLL_MODES?.PUBLIC ?? "publicroll" });
      return { roll, rollTotal, result, injury: applied.injury ?? null, location: WOUND_LOCATION_RULES.find(location => location.key === applied.location) ?? null };
    });
  }
  function setWoundDieAppearance(roll) {
    if (!game.dice3d || !Array.isArray(roll.terms)) return;
    const die = roll.terms.find(term => Number(term.faces) === 100);
    if (die) { die.options ??= {}; die.options.appearance = { colorset: "custom", foreground: "#fff4f4", background: "#b71c1c", outline: "#5a0000", edge: "#5a0000" }; }
  }
  function removeInjury(actor, id) {
    return queueWoundUpdate(actor, async () => {
      if (!canManage(actor)) return false;
      const data = readData(actor);
      const index = data.injuries.findIndex(injury => injury.id === id);
      if (index < 0) return false;
      data.injuries.splice(index, 1);
      await writeInjuryListData(actor, data);
      await syncWoundPenaltyEffect(actor, data);
      refresh(actor);
      return true;
    });
  }
  function addManualWound(actor, key, options = {}) {
    return queueWoundUpdate(actor, async () => {
      if (!canManage(actor)) return null;
      const definition = manualDefinitions().find(choice => choice.key === key);
      if (!definition) return null;
      const choices = manualLocations(actor, key);
      const selected = options.location ? choices.find(choice => choice.location === options.location && (choice.limbRoll ?? 0) === (options.limbRoll ?? 0)) : choices[0];
      if (!selected) return null;
      const data = readData(actor);
      const injury = await createInjury(selected.location, definition.severityRoll);
      injury.manual = true;
      if (["severedTendon", "tornMuscle"].includes(key)) injury.limbRoll = selected.limbRoll;
      if (key === "lostFingers") {
        const amount = options.fingersLost ?? 1;
        if (!Number.isInteger(amount) || amount < 1 || amount > 4) return null;
        const previous = data.injuries.find(entry => entry.location === injury.location && entry.resultKey === "lostFingers");
        injury.fingersLost = Math.min(4, (Number(previous?.fingersLost) || 0) + amount);
        if (previous) { injury.id = previous.id; data.injuries = data.injuries.filter(entry => entry.id !== previous.id); }
        if (injury.fingersLost === 4) Object.assign(injury, { resultKey: "lostHand", severityRoll: 9 });
      }
      const subsumed = injury.resultKey === "lostArm" ? ["lostFingers", "lostHand"]
        : injury.resultKey === "lostLeg" ? ["lostFoot"] : injury.resultKey === "lostHand" ? ["lostFingers"] : [];
      data.injuries = data.injuries.filter(entry => entry.location !== injury.location || !subsumed.includes(entry.resultKey));
      if (!canManage(actor)) return null;
      data.injuries.push(injury);
      await writeInjuryListData(actor, data);
      await syncWoundPenaltyEffect(actor, data);
      refresh(actor);
      return injury;
    });
  }
  async function applyConfiguredStatus(actor, preferredId) {
    const statusId = globalThis.CONFIG?.specialStatusEffects?.[preferredId.toUpperCase()] ?? preferredId;
    await actor.toggleStatusEffect?.(statusId, { active: true, overlay: false });
  }
  function injuryPenalties(injury) {
    const outcome = injuryOutcome(injury);
    if (outcome?.changes) return outcome.changes;
    if (!injury.legacy || injury.status === "ok") return [];
    const penalties = [["con", -1]];
    if (injury.status === "wounded") return penalties;
    if (["rightArm", "leftArm", "rightLeg", "leftLeg"].includes(injury.location)) penalties.push(["str", -1], ["con", -1]);
    else if (injury.location === "body") penalties.push(["con", -2]);
    else if (injury.location === "head") penalties.push(["wis", -1], ["int", -1]);
    return penalties;
  }
  function buildWoundPenaltyChanges(data) {
    const penalties = new Map();
    let maxHpPenalty = 0;
    for (const injury of data.injuries) {
      for (const [ability, value] of injuryPenalties(injury)) penalties.set(ability, (penalties.get(ability) ?? 0) + value);
      const outcome = injuryOutcome(injury);
      maxHpPenalty += Number(outcome?.maxHpPenaltyFormula ? injury.maxHpPenalty : outcome?.maxHpPenalty) || 0;
    }
    const mode = globalThis.CONST?.ACTIVE_EFFECT_MODES?.ADD ?? 2;
    const changes = [...penalties].map(([ability, value]) => ({ key: `system.abilities.${ability}.value`, value: String(value), mode }));
    if (maxHpPenalty > 0) changes.push({ key: "system.attributes.hp.max", value: String(-maxHpPenalty), mode });
    return changes;
  }
  function buildWoundStatusEffects(data) {
    const statuses = new Set();
    for (const injury of data.injuries) {
      const outcome = injuryOutcome(injury);
      if (!outcome?.statusEffect || !(injury.durationValue > 0)) continue;
      const preferred = globalThis.CONFIG?.specialStatusEffects?.BLIND ?? outcome.statusEffect;
      const configured = (globalThis.CONFIG?.statusEffects ?? []).find(effect => [preferred, outcome.statusEffect, "blinded"].includes(effect.id));
      statuses.add(configured?.id ?? preferred);
    }
    return [...statuses];
  }
  async function syncWoundPenaltyEffect(actor, data = null) {
    if (!actor?.isOwner || game.system?.id !== "shadowdark") return;
    const existing = actor.effects?.find(effect => effect.getFlag?.(MODULE_ID, EFFECT_FLAG) ?? effect.flags?.[MODULE_ID]?.[EFFECT_FLAG]);
    const changes = isPlayerActor(actor) ? buildWoundPenaltyChanges(data ?? readData(actor)) : [];
    const statuses = isPlayerActor(actor) ? buildWoundStatusEffects(data ?? readData(actor)) : [];
    if (!changes.length && !statuses.length) { if (existing) await existing.delete(); return; }
    const effectData = { name: "Wound Penalties", img: "icons/svg/blood.svg", changes, statuses, disabled: false, origin: actor.uuid, flags: { [MODULE_ID]: { [EFFECT_FLAG]: true } } };
    if (existing) await existing.update(effectData);
    else await actor.createEmbeddedDocuments("ActiveEffect", [effectData]);
  }
  async function migrateDetailedWounds() {
    if (!isMigrationAuthority() || Number(getSetting(SETTING_MIGRATION_VERSION, 0)) >= WOUND_MIGRATION_VERSION) return { migrated: 0, errors: 0, skipped: true };
    let migrated = 0;
    let errors = 0;
    const actors = new Map((game.actors ?? []).map(actor => [actor.uuid, actor]));
    for (const scene of game.scenes ?? []) for (const token of scene.tokens ?? []) if (token.actor) actors.set(token.actor.uuid, token.actor);
    for (const actor of actors.values()) {
      try {
        if (!isPlayerActor(actor)) { await syncWoundPenaltyEffect(actor); continue; }
        await queueWoundUpdate(actor, async () => {
          const raw = actor.getFlag(MODULE_ID, FLAG_KEY);
          const data = readData(actor);
          if (raw != null && JSON.stringify(raw) !== JSON.stringify(data)) {
            await writeInjuryListData(actor, data);
            migrated++;
          }
          await syncWoundPenaltyEffect(actor, data);
        });
      } catch (error) { errors++; console.error(`${MODULE_ID} | Detailed Wounds | migration error`, actor.name, error); }
    }
    if (!errors) await game.settings.set(MODULE_ID, SETTING_MIGRATION_VERSION, WOUND_MIGRATION_VERSION);
    return { migrated, errors, skipped: false };
  }
  Hooks.once("ready", async () => {
    const mod = game.modules.get(MODULE_ID);
    if (!mod) return;
    mod.api ??= {};
    mod.api.wounds = {
      rollTable: JSON.parse(JSON.stringify(WOUND_ROLL_TABLE)), getRollOutcome: getWoundResultForRoll, getOutcome: getWoundOutcome,
      get: actor => isPlayerActor(actor) ? readData(actor) : null,
      getPenaltyChanges: actor => isPlayerActor(actor) ? buildWoundPenaltyChanges(readData(actor)) : [],
      getStatusEffects: actor => isPlayerActor(actor) ? buildWoundStatusEffects(readData(actor)) : [],
      withUpdate: queueWoundUpdate, rollRandom: rollRandomWound, remove: removeInjury, open: openWoundsApplication,
      add: addManualWound, getScarCount, setScarCount, manualOptions: () => manualDefinitions(),
      refresh, sync: syncWoundPenaltyEffect, renderList: renderWoundsHtml, renderSummary: renderWoundsSummaryHtml, migrateLegacyData: migrateDetailedWounds
    };
    await migrateDetailedWounds();
  });
})();
