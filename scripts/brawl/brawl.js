const MODULE_ID = "mk-shadowdark";
const activeRolls = new Set();
const queues = new Map();

function localize(key, data = {}) {
  return globalThis.game?.i18n?.format?.(`MK_SHADOWDARK.brawl.${key}`, data) ?? key;
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

function flag(message, key) {
  return message?.getFlag?.(MODULE_ID, key) ?? message?.flags?.[MODULE_ID]?.[key];
}

function primaryGM() {
  return Array.from(globalThis.game?.users ?? []).filter(user => user.active && user.isGM)
    .sort((left, right) => left.id.localeCompare(right.id))[0] ?? null;
}

function isAuthority() {
  return Boolean(primaryGM() && globalThis.game?.user?.id === primaryGM().id);
}

function ownsActor(user, actor) {
  return Boolean(user && actor && (user.isGM
    || actor.testUserPermission?.(user, globalThis.CONST?.DOCUMENT_OWNERSHIP_LEVELS?.OWNER ?? 3) === true));
}

function isBrawler(actor) {
  return ["Player", "NPC"].includes(actor?.type);
}

function tokenDocument(token) {
  return token?.document ?? token;
}

function onCanvas(token) {
  return Boolean(token?.documentName === "Token" && token.actor && token.parent?.id
    && token.parent.id === globalThis.canvas?.scene?.id);
}

async function resolveParticipant(participant) {
  const token = await globalThis.fromUuid?.(participant?.tokenUuid);
  return token?.documentName === "Token" && token.actor?.uuid === participant?.actorUuid ? token : null;
}

function rollTotal(message) {
  const roll = message?.rolls?.[0];
  return roll && Number.isFinite(roll.total) ? roll.total : null;
}

function messageVisibility(message, response) {
  const recipients = entry => Array.from(entry?.whisper ?? [], user => typeof user === "string" ? user : user.id);
  const first = recipients(message);
  const second = recipients(response);
  let whisper = first.length && second.length ? first.filter(id => second.includes(id)) : first.length ? first : second;
  // An empty whisper array is public. Disjoint private rolls remain GM-only.
  if (first.length && second.length && !whisper.length)
    whisper = Array.from(globalThis.game?.users ?? []).filter(user => user.isGM).map(user => user.id);
  return { whisper, blind: Boolean(message?.blind || response?.blind) };
}

function opposedWinner(attacker, defender) {
  if (!Number.isFinite(attacker) || !Number.isFinite(defender)) return null;
  return attacker === defender ? "tie" : attacker > defender ? "attacker" : "defender";
}

function actingSide(state) {
  if (state.status === "reroll") return "attacker";
  return state.status === "opposed" ? "defender" : state.winner;
}

function button(action, label) {
  return `<button type="button" data-mk-brawl-action="${action}">${escapeHtml(localize(label))}</button>`;
}

function pendingTurn(message) {
  const state = flag(message, "brawl");
  if (!state) return flag(message, "brawlTurn");
  if (!["opposed", "reroll"].includes(state.status)) return null;
  const side = actingSide(state);
  const { tokenUuid, actorUuid } = state[side];
  return { messageId: message.id, round: state.round ?? 1, side, tokenUuid, actorUuid,
    attacker: state.attacker.name, defender: state.defender.name };
}

function turnContent(attacker, defender, reroll = false) {
  const prompt = localize(reroll ? "attackerPrompt" : "defensePrompt", { attacker, defender });
  const controls = reroll ? button("reroll", "rerollStr") : button("str", "defendStr") + button("dex", "defendDex");
  return `<section class="mk-brawl-prompt"><p>${escapeHtml(prompt)}</p><div class="mk-brawl-actions">${controls}</div></section>`;
}

// The owner receives only the action. Keep private totals on the original GM-authored card.
function syncTurnPrompt(card) {
  return queueBrawlWork(`turn:${card.id}`, () => updateTurnPrompt(card.id));
}

async function updateTurnPrompt(messageId) {
  const message = game.messages.get(messageId);
  const turn = pendingTurn(message);
  const existing = Array.from(game.messages).filter(entry => entry.author?.isGM && flag(entry, "brawlTurn")?.messageId === messageId);
  let recipients = [];
  if (turn && message.whisper?.length) {
    const token = await resolveParticipant(turn);
    const visible = messageVisibility(message).whisper;
    recipients = Array.from(game.users).filter(user => !user.isGM && ownsActor(user, token?.actor)
      && (message.blind || !visible.includes(user.id))).map(user => user.id);
  }
  let matched = false;
  for (const prompt of existing) {
    const old = flag(prompt, "brawlTurn");
    const audience = messageVisibility(prompt).whisper;
    if (!matched && recipients.length && old.side === turn.side && old.round === turn.round
      && audience.length === recipients.length && recipients.every(id => audience.includes(id))) matched = true;
    else if (isAuthority()) await prompt.delete();
  }
  if (!matched && recipients.length && isAuthority() && game.messages.get(message.id)) await ChatMessage.create({
    content: turnContent(turn.attacker, turn.defender, turn.side === "attacker"),
    whisper: recipients, flags: { [MODULE_ID]: { brawlTurn: turn } }
  });
}

function cardContent(state) {
  if (state.status === "opposed") {
    return turnContent(state.attacker.name, state.defender.name);
  }
  const row = side => {
    const participant = state[side];
    const result = `${participant.ability.toUpperCase()}: ${participant.total}`;
    const winnerClass = state.winner === side ? ' class="mk-brawl-winner"' : "";
    return `<div class="mk-brawl-participant"><strong${winnerClass}>${escapeHtml(participant.name)}</strong><span>${escapeHtml(result)}</span></div>`;
  };
  let controls = "";
  if (state.status === "reroll") {
    controls = `<p>${escapeHtml(localize("tie"))}</p><div class="mk-brawl-actions">${button("reroll", "rerollStr")}</div>`;
  } else if (state.winner === "tie") {
    controls = `<p>${escapeHtml(localize("tie"))}</p>`;
  } else {
    controls = `<p>${escapeHtml(localize("winner", { name: state[state.winner].name }))}</p>`;
    controls += `<p class="mk-brawl-note">${escapeHtml(localize("examples"))}</p>`;
  }
  return `<section class="mk-brawl-card"><h3><i class="fa-solid fa-hand-fist" aria-hidden="true"></i> ${escapeHtml(localize("name"))}</h3>${row("attacker")}${row("defender")}${controls}</section>`;
}

async function nativeCheck(actor, ability, opponent) {
  const dice = globalThis.shadowdark?.dice;
  if (typeof actor?.system?.rollConfigGenerators?.check !== "function"
    || typeof dice?.rollDialog !== "function" || typeof dice?.roll !== "function") {
    throw new Error(localize("unavailable"));
  }
  const config = {
    actorUuid: actor.uuid, check: { stat: ability }, skipPrompt: false,
    title: localize("name"), heading: localize("check", { ability: ability.toUpperCase(), name: opponent })
  };
  await actor.system.rollConfigGenerators.check(config);
  if (!await dice.rollDialog(config)) return null;
  if (globalThis.Hooks?.call?.("SD-Stat-Check", config) === false) return null;
  // Opposed checks compare totals, without an AC/DC or automatic critical victory.
  delete config.mainRoll.dc;
  config.mainRoll.canCritical = false;
  config.mainRoll.type = "main";
  const roll = await dice.roll(config.mainRoll, actor.getRollData?.() ?? {});
  return roll && Number.isFinite(roll.total) ? { roll, rollMode: config.rollMode } : null;
}

async function postRoll(result, actor, key, data, ability) {
  return result.roll.toMessage({
    speaker: globalThis.ChatMessage.getSpeaker({ actor }),
    flavor: escapeHtml(localize("check", { ability: ability.toUpperCase(), name: actor.name })),
    flags: { [MODULE_ID]: { [key]: data } }
  }, { rollMode: result.rollMode });
}

async function startBrawl(actor, sourceToken) {
  if (!isBrawler(actor) || !ownsActor(globalThis.game?.user, actor)) return false;
  if (!primaryGM()) {
    globalThis.ui?.notifications?.warn?.(localize("needGM"));
    return false;
  }
  const targets = Array.from(globalThis.game?.user?.targets ?? [], tokenDocument).filter(onCanvas);
  const attacker = tokenDocument(sourceToken ?? actor.token
    ?? globalThis.canvas?.tokens?.controlled?.find(token => token.actor?.uuid === actor.uuid)
    ?? actor.getActiveTokens?.()?.[0]);
  const defender = targets[0];
  if (targets.length !== 1 || !onCanvas(attacker) || attacker.actor.uuid !== actor.uuid
    || !isBrawler(defender?.actor) || defender.actor.uuid === actor.uuid) {
    globalThis.ui?.notifications?.warn?.(localize("needTarget"));
    return false;
  }
  if (activeRolls.has(actor.uuid)) return false;
  activeRolls.add(actor.uuid);
  try {
    const roll = await nativeCheck(actor, "str", defender.name);
    if (!roll || !onCanvas(attacker) || !onCanvas(defender)) return false;
    await postRoll(roll, actor, "brawlRequest", { attackerUuid: attacker.uuid, defenderUuid: defender.uuid }, "str");
    return true;
  } finally { activeRolls.delete(actor.uuid); }
}

async function actOnBrawl(message, action) {
  const turn = pendingTurn(message);
  if (!message?.author?.isGM || !turn || !primaryGM()) return false;
  const { messageId, round, side } = turn;
  const reroll = side === "attacker";
  if (reroll ? action !== "reroll" : !["str", "dex"].includes(action)) return false;
  const token = await resolveParticipant(turn);
  if (!ownsActor(globalThis.game?.user, token?.actor)) return false;
  const key = messageId;
  if (activeRolls.has(key)) return false;
  activeRolls.add(key);
  try {
    const ability = reroll ? "str" : action;
    const roll = await nativeCheck(token.actor, ability, reroll ? turn.defender : turn.attacker);
    if (!roll) return false;
    await postRoll(roll, token.actor, "brawlResponse", { messageId, round, side, ability }, ability);
    return true;
  } finally { activeRolls.delete(key); }
}

async function createBrawl(request) {
  const data = flag(request, "brawlRequest");
  if (rollTotal(request) === null || flag(request, "brawlCardId")
    || Array.from(game.messages ?? []).some(message => message.author?.isGM && flag(message, "brawl")?.requestId === request.id)) return;
  const attacker = await globalThis.fromUuid?.(data?.attackerUuid);
  const defender = await globalThis.fromUuid?.(data?.defenderUuid);
  if (attacker?.documentName !== "Token" || defender?.documentName !== "Token"
    || !attacker.parent?.id || attacker.parent.id !== defender.parent?.id
    || !isBrawler(attacker.actor) || !isBrawler(defender.actor)
    || attacker.actor.uuid === defender.actor.uuid || !ownsActor(request.author, attacker.actor)) return;
  const participant = token => ({ tokenUuid: token.uuid, actorUuid: token.actor.uuid, name: token.name, total: null, ability: null });
  const state = {
    requestId: request.id, round: 1, status: "opposed", winner: null,
    attacker: { ...participant(attacker), total: rollTotal(request), ability: "str" }, defender: participant(defender)
  };
  if (!isAuthority()) return;
  const card = await globalThis.ChatMessage.create({
    content: cardContent(state), ...messageVisibility(request), flags: { [MODULE_ID]: { brawl: state } }
  });
  // Remember completed requests so deleting a card cannot resurrect it on GM reload.
  if (card?.id && isAuthority()) await request.setFlag(MODULE_ID, "brawlCardId", card.id);
  if (card) await syncTurnPrompt(card);
}

async function resolveResponse(response) {
  const data = flag(response, "brawlResponse");
  const message = globalThis.game?.messages?.get(data?.messageId);
  const stored = flag(message, "brawl");
  if (!message?.author?.isGM || !stored || stored.status === "resolved") return;
  // A GM reconnect between posting the result and retiring the prompt can replay this submission.
  if (Array.from(game.messages).some(entry => entry.author?.isGM && flag(entry, "brawl")?.previousPromptId === message.id)) {
    await message.delete();
    await syncTurnPrompt(message);
    return;
  }
  const state = JSON.parse(JSON.stringify(stored));
  // Saved submissions from an earlier tied round cannot supply either reroll.
  if ((data.round ?? 1) !== (state.round ?? 1)) return;
  const side = actingSide(state);
  if (!["attacker", "defender"].includes(side)) return;
  const token = await resolveParticipant(state[side]);
  if (!ownsActor(response.author, token?.actor)) return;
  if (state.status === "reroll") {
    if (data.side !== "attacker" || data.ability !== "str" || rollTotal(response) === null) return;
    state.attacker.total = rollTotal(response);
    state.attacker.ability = "str";
    state.defender.total = null;
    state.defender.ability = null;
    state.winner = null;
    state.status = "opposed";
  } else if (state.status === "opposed") {
    if ((data.side ?? "defender") !== "defender"
      || !["str", "dex"].includes(data.ability) || rollTotal(response) === null) return;
    state.defender.total = rollTotal(response);
    state.defender.ability = data.ability;
    state.winner = opposedWinner(state.attacker.total, state.defender.total);
    state.status = state.winner === "tie" ? "reroll" : "resolved";
    if (state.winner === "tie") state.round = (state.round ?? 1) + 1;
  } else return;
  if (!isAuthority()) return;
  const display = { content: cardContent(state), ...messageVisibility(message, response) };
  if (state.status === "opposed") {
    await message.update({ ...display, [`flags.${MODULE_ID}.brawl`]: state });
    await syncTurnPrompt(message);
    return;
  }
  // Create a new chat entry so the result follows the defense roll in the log.
  state.previousPromptId = message.id;
  const result = await globalThis.ChatMessage.create({ ...display, flags: { [MODULE_ID]: { brawl: state } } });
  if (result && isAuthority()) {
    await message.delete();
    await syncTurnPrompt(message);
    if (state.status === "reroll") await syncTurnPrompt(result);
  }
}

async function queueBrawlWork(key, work) {
  const previous = queues.get(key) ?? Promise.resolve();
  const next = previous.catch(() => {}).then(() => {
    if (!isAuthority()) return;
    return work();
  });
  queues.set(key, next);
  try { await next; } finally { if (queues.get(key) === next) queues.delete(key); }
}

async function handleBrawlMessage(message) {
  if (!isAuthority()) return;
  const request = flag(message, "brawlRequest");
  const response = flag(message, "brawlResponse");
  if (request) return queueBrawlWork(message.id, () => createBrawl(message));
  if (response) return queueBrawlWork(response.messageId, () => resolveResponse(message));
}

function reportError(error) {
  console.error(`${MODULE_ID} | Brawl`, error);
  globalThis.ui?.notifications?.error?.(localize("failed"));
}

function renderBrawlCard(message, html) {
  const turn = pendingTurn(message);
  const root = html?.[0] ?? html;
  if (!message?.author?.isGM || !turn || !root?.querySelectorAll) return;
  for (const button of root.querySelectorAll("[data-mk-brawl-action]")) {
    button.disabled = true;
    void resolveParticipant(turn).then(token => {
      button.disabled = !primaryGM() || !ownsActor(globalThis.game?.user, token?.actor);
    }).catch(reportError);
    if (button.dataset.mkBrawlBound) continue;
    button.dataset.mkBrawlBound = "true";
    button.addEventListener("click", event => {
      event.preventDefault();
      event.stopPropagation();
      void actOnBrawl(message, button.dataset.mkBrawlAction).catch(reportError);
    });
  }
}

function addBrawlEntry(app, html) {
  const actor = app?.actor ?? app?.object;
  const root = html?.[0] ?? html;
  if (!isBrawler(actor) || !root?.querySelector || root.querySelector("[data-mk-brawl-entry]")) return;
  const labels = ["SHADOWDARK.sheet.player.melee_attacks", "SHADOWDARK.sheet.npc.attacks_label"]
    .map(key => globalThis.game?.i18n?.localize?.(key));
  const box = Array.from(root.querySelectorAll(".tab-abilities .SD-box"))
    .find(entry => labels.includes(entry.querySelector(":scope > .header label")?.textContent?.trim()));
  const container = box?.querySelector(":scope > .content") ?? root.querySelector(".mk-dashboard-slot-column-left");
  if (!container) return;
  const entry = document.createElement("div");
  entry.className = "attack item mk-brawl-entry";
  entry.dataset.mkBrawlEntry = "true";
  const attack = document.createElement("a");
  attack.className = "rollable";
  attack.dataset.action = "mk-brawl";
  attack.title = localize("hint");
  attack.innerHTML = `<i class="fa-solid fa-dice-d20" aria-hidden="true"></i> <b class="item-name">${escapeHtml(localize("name"))}</b>`;
  const canRoll = ownsActor(globalThis.game?.user, actor) && app.isEditable !== false;
  attack.setAttribute("role", "button");
  attack.setAttribute("aria-disabled", String(!canRoll));
  attack.tabIndex = canRoll ? 0 : -1;
  const activate = event => {
    event.preventDefault();
    event.stopPropagation();
    if (!canRoll) return;
    void startBrawl(actor, app.token).catch(reportError);
  };
  attack.addEventListener("click", activate);
  attack.addEventListener("keydown", event => {
    if (event.key === "Enter" || event.key === " ") activate(event);
  });
  const subtext = document.createElement("span");
  subtext.className = "item-subtext";
  subtext.textContent = localize("weaponSubtext");
  entry.append(attack, subtext);
  container.append(entry);
}

async function resumeBrawls() {
  if (!isAuthority()) return;
  for (const message of Array.from(globalThis.game?.messages ?? [])) {
    const stored = flag(message, "brawl");
    if (message.author?.isGM && isAuthority()) {
      let state = null;
      // Finish saved outcome menus with a result the table can adjudicate freely.
      if (stored?.status === "choice") state = { ...stored, status: "resolved" };
      // Reopen ties saved by the original no-effect rule when the GM reconnects.
      else if (stored?.status === "resolved" && stored.winner === "tie" && !stored.outcome)
        state = { ...stored, status: "reroll", round: (stored.round ?? 1) + 1 };
      else if (stored?.status === "opposed" && message.content?.includes('class="mk-brawl-card"'))
        state = stored;
      if (state) await message.update({ content: cardContent(state), [`flags.${MODULE_ID}.brawl`]: state });
      if (stored && message.whisper?.length && pendingTurn(message)) await syncTurnPrompt(message);
      const linked = flag(message, "brawlTurn");
      if (linked && !game.messages.get(linked.messageId) && game.messages.get(message.id)) await message.delete();
    }
    await handleBrawlMessage(message);
  }
}

Hooks.on("createChatMessage", message => { void handleBrawlMessage(message).catch(reportError); });
Hooks.on("deleteChatMessage", message => {
  if (isAuthority() && flag(message, "brawl")) void syncTurnPrompt(message).catch(reportError);
});
for (const hook of ["renderChatMessage", "renderChatMessageHTML"]) Hooks.on(hook, renderBrawlCard);
for (const hook of ["renderActorSheet", "renderActorSheetV2", "renderPlayerSheetSD", "renderNpcSheetSD"])
  Hooks.on(hook, addBrawlEntry);
Hooks.on("userConnected", () => { void resumeBrawls().catch(reportError); });
Hooks.once("ready", () => {
  if (globalThis.game?.system?.id !== "shadowdark") return;
  const mod = globalThis.game?.modules?.get(MODULE_ID);
  if (mod) { mod.api ??= {}; mod.api.brawl = { start: startBrawl }; }
  void resumeBrawls().catch(reportError);
});

export { actOnBrawl, addBrawlEntry, cardContent, handleBrawlMessage, opposedWinner, renderBrawlCard, startBrawl };
