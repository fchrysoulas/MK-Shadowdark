import { advanceWoundRecovery, classifyWoundRecovery, getStoredOutcome, planRecoveryRounds, RECOVERY_KIND } from "./recovery-core.js";
import { normalizeInjuryListData, writeInjuryListData } from "./injury-list-core.js";

const MODULE_ID = "mk-shadowdark";
const FLAG_KEY = "detailedWounds";
const EFFECT_FLAG = "woundPenalties";
const combatRounds = new Map();
const actorUpdates = new WeakMap();

function isEnabled() {
  try {
    return game.settings.get(MODULE_ID, "detailedWoundsEnabled") !== false;
  } catch (_error) {
    return true;
  }
}

function isPlayerActor(actor) {
  return actor?.documentName === "Actor" && actor.type === "Player";
}

function isPrimaryActiveGM() {
  const activeGms = (game.users ?? [])
    .filter(user => user.active && user.isGM)
    .sort((left, right) => String(left.id).localeCompare(String(right.id)));
  const authority = activeGms[0];
  return authority ? game.user?.id === authority.id : game.user?.isGM === true;
}

function currentRound(combat) {
  const round = Math.floor(Number(combat?.round));
  return Number.isFinite(round) && round > 0 ? round : 0;
}

function activeEffectForWoundPenalties(actor) {
  return actor?.effects?.find(effect => (
    effect.getFlag?.(MODULE_ID, EFFECT_FLAG)
    ?? effect.flags?.[MODULE_ID]?.[EFFECT_FLAG]
  ));
}

async function syncWoundPenaltyEffect(actor) {
  const woundsApi = game.modules.get(MODULE_ID)?.api?.wounds;
  if (typeof woundsApi?.getPenaltyChanges !== "function") return;

  const existing = activeEffectForWoundPenalties(actor);
  const changes = woundsApi.getPenaltyChanges(actor) ?? [];
  const statuses = woundsApi.getStatusEffects?.(actor) ?? [];

  if (!changes.length && !statuses.length) {
    if (existing) await existing.delete();
    return;
  }

  const effectData = {
    name: "Wound Penalties",
    img: "icons/svg/blood.svg",
    changes,
    statuses,
    disabled: false,
    origin: actor.uuid,
    flags: { [MODULE_ID]: { [EFFECT_FLAG]: true } }
  };

  if (existing) await existing.update(effectData);
  else await actor.createEmbeddedDocuments("ActiveEffect", [effectData]);
}

function queueActorUpdate(actor, update) {
  const woundsApi = game.modules.get(MODULE_ID)?.api?.wounds;
  if (typeof woundsApi?.withUpdate === "function") return woundsApi.withUpdate(actor, update);
  const previous = actorUpdates.get(actor) ?? Promise.resolve();
  const pending = previous.catch(() => {}).then(update);
  actorUpdates.set(actor, pending);
  const clear = () => { if (actorUpdates.get(actor) === pending) actorUpdates.delete(actor); };
  pending.then(clear, clear);
  return pending;
}

function readWounds(actor) {
  return normalizeInjuryListData(actor.getFlag(MODULE_ID, FLAG_KEY));
}

function hpValue(actor) {
  const hp = Number(actor?.system?.attributes?.hp?.value);
  if (!Number.isFinite(hp) || hp < 0) throw new Error("Stubborn Bleed requires valid native Shadowdark HP.");
  return hp;
}

function requireRoundAuthority() {
  if (!isEnabled() || !isPrimaryActiveGM()) throw new Error("Round recovery authority changed; no further wound updates were applied.");
}

async function finishRoundTick(actor, injuryId, { combatId = "", round = 0 } = {}) {
  requireRoundAuthority();
  const data = readWounds(actor);
  const injury = data.injuries.find(entry => entry.id === injuryId);
  if (!injury) return [];
  const result = advanceWoundRecovery({ version: data.version, injuries: [injury] }, { rounds: 1 });
  if (!result.changed) return [];
  const entry = result.data.injuries[0];
  if (entry) delete entry.pendingBleed;
  if (entry && combatId && Number(entry.durationValue) > 0) {
    entry.roundCombatId = combatId;
    entry.roundProcessed = round;
  }
  data.injuries = data.injuries.flatMap(current => current.id === injuryId ? (entry ? [entry] : []) : [current]);
  await writeInjuryListData(actor, data);
  return result.transitions;
}

async function settleBleedTick(actor, injuryId) {
  requireRoundAuthority();
  const data = readWounds(actor);
  const wound = data.injuries.find(entry => entry.id === injuryId);
  const pending = wound?.pendingBleed;
  if (!pending) return [];
  if (wound.resultKey !== "stubbornBleed" || wound.durationValue !== pending.durationBefore) {
    throw new Error("The wound changed during a pending Stubborn Bleed tick; review it before advancing.");
  }
  const currentHp = hpValue(actor);
  if (pending.attempted && currentHp === pending.afterHp) {
    return finishRoundTick(actor, injuryId, { combatId: pending.combatId, round: pending.round });
  }
  if (pending.attempted || currentHp !== pending.beforeHp) {
    throw new Error("A pending Stubborn Bleed tick needs GM review; damage was not replayed.");
  }
  if (typeof actor.applyDamage !== "function") throw new Error("Stubborn Bleed requires Shadowdark Actor.applyDamage.");
  // Claim the native damage call before starting it. Reloads and retries can
  // confirm its resulting HP, but must never replay an uncertain damage call.
  pending.attempted = true;
  await writeInjuryListData(actor, data);
  requireRoundAuthority();
  const deathTimer = game.modules.get(MODULE_ID)?.api?.deathTimer ?? globalThis.MKShadowdarkDeathTimer;
  const context = { critical: false, sourceId: pending.id, deduplicate: true, dedupeKey: pending.id };
  const apply = () => actor.applyDamage(pending.amount);
  if (typeof deathTimer?.withDamageContext === "function") await deathTimer.withDamageContext(actor, context, apply);
  else await apply();
  // Shadowdark 4.x can return before its Actor.update has completed.
  for (const delay of [0, 20, 40, 80, 160, 320, 500]) {
    if (delay) await new Promise(resolve => setTimeout(resolve, delay));
    if (hpValue(actor) === pending.afterHp) {
      return finishRoundTick(actor, injuryId, { combatId: pending.combatId, round: pending.round });
    }
  }
  throw new Error("Stubborn Bleed HP update is still pending; the damage call will not be replayed.");
}

async function applyBleedTick(actor, injuryId, outcome, { combatId = "", round = 0 } = {}) {
  requireRoundAuthority();
  const roll = new Roll(outcome.damageFormula);
  await roll.evaluate();
  requireRoundAuthority();
  const data = readWounds(actor);
  const amount = Math.min(4, Math.max(1, Math.floor(Number(roll.total) || 1)));
  const beforeHp = hpValue(actor);
  const maximumHp = Number(actor?.system?.attributes?.hp?.max);
  if (!Number.isFinite(maximumHp) || maximumHp < 0) throw new Error("Stubborn Bleed requires valid native maximum HP.");
  const wound = data.injuries.find(entry => entry.id === injuryId);
  if (!wound) return [];
  const id = combatId ? `wound-bleed:${actor.uuid}:${injuryId}:${combatId}:${round}`
    : `wound-bleed:${actor.uuid}:${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`}`;
  wound.pendingBleed = {
    id, beforeHp, afterHp: Math.max(0, Math.min(maximumHp, beforeHp - amount)), amount,
    durationBefore: wound.durationValue, attempted: false, combatId, round
  };
  await writeInjuryListData(actor, data);
  const transitions = await settleBleedTick(actor, injuryId);
  await roll.toMessage?.({
    speaker: globalThis.ChatMessage?.getSpeaker?.({ actor }),
    flavor: `Stubborn Bleed: lose ${amount} HP${combatId ? ` (round ${round})` : ""}.`
  }, { rollMode: globalThis.CONST?.DICE_ROLL_MODES?.PUBLIC ?? "publicroll" });
  return transitions;
}

function advanceActorRecovery(actor, options = {}) {
  if (!isPlayerActor(actor) || typeof actor?.setFlag !== "function") {
    return Promise.resolve({ changed: false, transitions: [], source: options.source ?? "manual" });
  }
  return queueActorUpdate(actor, () => advanceActorRecoveryNow(actor, options));
}

async function advanceActorRecoveryNow(actor, {
  rounds = 0,
  restDays = 0,
  source = "manual",
  combatId = "",
  fromRound = 0
} = {}) {
  if (!isEnabled() || !isPlayerActor(actor) || typeof actor?.setFlag !== "function") {
    return { changed: false, transitions: [], source };
  }

  const rawData = actor.getFlag(MODULE_ID, FLAG_KEY);
  if (!rawData) return { changed: false, transitions: [], source };

  const hasPending = readWounds(actor).injuries.some(injury => injury.pendingBleed);
  if ((Number(rounds) > 0 || hasPending) && !isPrimaryActiveGM()) {
    return { changed: false, transitions: [], source, skipped: true };
  }
  const transitions = [];
  try {
    for (const injury of readWounds(actor).injuries.filter(entry => entry.pendingBleed)) transitions.push(...await settleBleedTick(actor, injury.id));
    const events = planRecoveryRounds(readWounds(actor), { rounds, combatId, fromRound });
    for (const round of events) {
      for (const { id } of readWounds(actor).injuries) {
        requireRoundAuthority();
        const wound = readWounds(actor).injuries.find(entry => entry.id === id);
        if (!wound || classifyWoundRecovery(wound.location, wound).kind !== RECOVERY_KIND.TEMPORARY_ROUNDS
          || !(Number(wound.durationValue) > 0)) continue;
        if (combatId && wound.roundCombatId === combatId && Number(wound.roundProcessed) >= round) continue;
        const outcome = getStoredOutcome(wound.location, wound);
        transitions.push(...(outcome?.damageFormula
          ? await applyBleedTick(actor, id, outcome, { combatId, round })
          : await finishRoundTick(actor, id, { combatId, round })));
      }
    }
    const rested = advanceWoundRecovery(readWounds(actor), { restDays });
    if (rested.changed) {
      await writeInjuryListData(actor, rested.data);
      transitions.push(...rested.transitions);
    }
    return { changed: transitions.length > 0, transitions, source, data: readWounds(actor) };
  } finally {
    if (!(Number(rounds) > 0 || hasPending) || isPrimaryActiveGM()) {
      await syncWoundPenaltyEffect(actor);
    }
    const wounds = game.modules.get(MODULE_ID)?.api?.wounds;
    if (wounds?.refresh) wounds.refresh(actor);
    else actor.sheet?.render?.(false);
  }
}

function uniqueCombatActors(combat) {
  const actors = new Map();
  for (const combatant of combat?.combatants ?? []) {
    const actor = combatant?.actor;
    if (!isPlayerActor(actor)) continue;
    const key = actor.uuid ?? actor.id;
    if (key && !actors.has(key)) actors.set(key, actor);
  }
  return [...actors.values()];
}

async function advanceCombatRecovery(combat, rounds, fromRound = Math.max(0, currentRound(combat) - rounds)) {
  const step = Math.max(0, Math.floor(Number(rounds)) || 0);
  if (!step || !isEnabled() || !isPrimaryActiveGM()) return [];

  const results = [];
  for (const actor of uniqueCombatActors(combat)) {
    try {
      const result = await advanceActorRecovery(actor, {
        rounds: step,
        source: "combat-round",
        combatId: combat.id,
        fromRound
      });
      results.push({ actorUuid: actor.uuid ?? actor.id, ...result });
    } catch (error) {
      console.error(`${MODULE_ID} | Detailed Wounds Recovery | Could not advance ${actor.name}.`, error);
    }
  }
  return results;
}

function initializeCombatRound(combat) {
  if (!combat?.id) return;
  combatRounds.set(combat.id, currentRound(combat));
}

function handleCombatUpdate(combat, changes) {
  if (!changes || !Object.prototype.hasOwnProperty.call(changes, "round")) return;

  const nextRound = currentRound(combat);
  const previousRound = combatRounds.get(combat.id);
  combatRounds.set(combat.id, nextRound);

  // Moving from the pre-combat state (round 0) into round 1 starts the
  // duration clock; it does not mean a combat round has already elapsed.
  if (!Number.isFinite(previousRound) || previousRound <= 0) return;
  const elapsedRounds = nextRound - previousRound;
  if (elapsedRounds <= 0 || !isEnabled() || !isPrimaryActiveGM()) return;

  return advanceCombatRecovery(combat, elapsedRounds, previousRound);
}

function registerRecoveryApi() {
  const mod = game.modules.get(MODULE_ID);
  if (!mod) return;

  mod.api = mod.api ?? {};
  mod.api.woundRecovery = {
    advanceActor: advanceActorRecovery,
    advanceCombat: advanceCombatRecovery
  };
}

Hooks.once("init", registerRecoveryApi);
Hooks.once("ready", () => {
  for (const combat of game.combats ?? []) initializeCombatRound(combat);
  if (isPrimaryActiveGM()) {
    for (const actor of game.actors ?? []) {
      if (isPlayerActor(actor) && readWounds(actor).injuries.some(injury => injury.pendingBleed)) {
        void advanceActorRecovery(actor, { source: "resume-bleed" }).catch(error => {
          console.error(`${MODULE_ID} | Detailed Wounds Recovery | Pending bleed needs review.`, error);
        });
      }
    }
  }
});
Hooks.on("createCombat", initializeCombatRound);
Hooks.on("updateCombat", handleCombatUpdate);
Hooks.on("deleteCombat", combat => {
  if (combat?.id) combatRounds.delete(combat.id);
});

export {
  advanceActorRecovery,
  advanceCombatRecovery,
  currentRound,
  handleCombatUpdate,
  initializeCombatRound,
  isPrimaryActiveGM,
  uniqueCombatActors
};
