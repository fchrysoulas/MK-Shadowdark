import test from "node:test";
import assert from "node:assert/strict";
import { buildEncounterData, rollReaction } from "../scripts/group-sheet/encounters/resolver.js";
import { DEFAULT_ENVIRONMENT_PROFILES } from "../scripts/libs/environment-context.js";

function fixture(t, { enabled = true, dice = [4, 4], cha = 2, renown = 12, table = false } = {}) {
  const names = ["game", "Roll", "fromUuid"];
  const previous = new Map(names.map(key => [key, globalThis[key]]));
  t.after(() => { for (const [key, value] of previous) { if (value === undefined) delete globalThis[key]; else globalThis[key] = value; } });
  const actor = { documentName: "Actor", type: "Player", uuid: "Actor.hero", name: "Hero", system: { renown, abilities: { cha: { mod: cha } } } };
  const calls = { formulas: [], native: 0, table: 0 };
  globalThis.game = { system: { id: "shadowdark" }, settings: { settings: new Map(), get: () => enabled } };
  globalThis.fromUuid = async uuid => uuid === actor.uuid ? actor : { documentName: "RollTable", name: "Custom", getResultsForRoll() { calls.table++; return [{ description: "Friendly" }]; } };
  globalThis.Roll = class {
    static create(formula) { calls.native++; return new this(formula); }
    constructor(formula) { this.formula = formula; calls.formulas.push(formula); }
    async evaluate() {
      const modifiers = [...this.formula.replace(/^2d6/, "").matchAll(/([+-])\s*(\d+)/g)].reduce((sum, match) => sum + (match[1] === "+" ? 1 : -1) * Number(match[2]), 0);
      this.total = dice.reduce((a, b) => a + b, 0) + modifiers;
      this.dice = [{ faces: 6, results: dice.map(result => ({ result })) }];
      return this;
    }
  };
  const profile = structuredClone(DEFAULT_ENVIRONMENT_PROFILES.default);
  if (table) profile.auxiliaryTables.reaction = "RollTable.custom";
  return { actor, calls, profile };
}

test("recognized reactions add Renown separately from optional CHA using the native roll class", async t => {
  const f = fixture(t);
  const result = await rollReaction(f.profile, {}, { reactionActorUuid: f.actor.uuid, reactionRecognized: true });
  assert.equal(result.renownBonus, 3);
  assert.equal(result.chaModifier, 0);
  assert.equal(result.total, 11);
  assert.equal(result.recognized, true);
  assert.equal(f.calls.formulas[0], "2d6 + 3");
  assert.equal(f.calls.native, 1);
  const both = await rollReaction(f.profile, {}, { reactionActorUuid: f.actor.uuid, reactionRecognized: true, addReactionCha: true });
  assert.equal(both.total, 13);
  assert.equal(f.calls.formulas[1], "2d6 + 2 + 3");
  const unknown = await rollReaction(f.profile, {}, { reactionActorUuid: f.actor.uuid, reactionRecognized: false });
  assert.equal(unknown.renownBonus, 0);
  assert.equal(unknown.recognized, false);
});

test("natural double ones override large bonuses and custom reaction tables even without recognition", async t => {
  const f = fixture(t, { dice: [1, 1], cha: 18, table: true });
  for (const reactionRecognized of [true, false]) {
    const result = await rollReaction(f.profile, {}, { reactionActorUuid: f.actor.uuid, reactionRecognized, addReactionCha: true });
    assert.equal(result.label, "Hostile");
    assert.equal(result.disposition, "hostile");
    assert.equal(result.naturalHostile, true);
  }
  assert.equal(f.calls.table, 0, "a custom table cannot turn double ones friendly");
});

test("disabled Renown leaves legacy reactions unchanged", async t => {
  const f = fixture(t, { enabled: false, dice: [1, 1], cha: 18 });
  const result = await rollReaction(f.profile, {}, { reactionActorUuid: f.actor.uuid, reactionRecognized: true, addReactionCha: true });
  assert.equal(result.renownBonus, 0);
  assert.equal(result.naturalHostile, false);
  assert.equal(result.label, "Friendly");
});

test("Group and NPC actors never supply a Renown bonus", async t => {
  const f = fixture(t);
  for (const kind of ["NPC", "Group"]) {
    f.actor.type = kind === "NPC" ? "NPC" : "Player";
    f.actor.flags = { "mk-shadowdark": { isGroup: kind === "Group" } };
    const result = await rollReaction(f.profile, {}, { reactionActorUuid: f.actor.uuid, reactionRecognized: true, addReactionCha: true });
    assert.equal(result.renownBonus, 0);
    assert.equal(result.actorUuid, "");
  }
});

test("natural hostile reactions also override encounter-level disposition metadata", async t => {
  const f = fixture(t, { dice: [1, 1], cha: 18 });
  const result = await buildEncounterData({
    profileId: "default", profile: f.profile, dangerLevel: "unsafe", period: "day", requestedPeriod: "day", terrain: "Road",
    draw: { encounter: { metadata: { disposition: "friendly", treasure: false, activity: "Resting" } } },
    options: { reactionActorUuid: f.actor.uuid, reactionRecognized: true, addReactionCha: true }
  });
  assert.equal(result.reaction.naturalHostile, true);
  assert.equal(result.disposition, "hostile");
  assert.equal(result.resolutionOptions.reactionRecognized, true);
});

test("fixed and skipped attitudes do not roll dice or apply Renown", async t => {
  const f = fixture(t);
  assert.equal((await rollReaction(f.profile, {}, { reactionMode: "skip" })).skipped, true);
  assert.equal((await rollReaction(f.profile, { metadata: { reaction: "Friendly" } })).fixed, true);
  assert.equal(f.calls.formulas.length, 0);
});
