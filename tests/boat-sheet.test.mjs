import test from "node:test";
import assert from "node:assert/strict";
import { installStoredInventoryTransport } from "./helpers/stored-inventory-transport.mjs";
import { readFileSync } from "node:fs";
import { BOAT_ACTOR_TYPE } from "../scripts/boat-sheet/constants.js";
import { getBoatCrew, buildBoatCrewData } from "../scripts/boat-sheet/crew.js";
import { storeBoatCargo } from "../scripts/boat-sheet/cargo.js";
import { transferVaultItemToActor, handleVaultTransferDrop } from "../scripts/libs/bastion-vault-transfer.js";
import { calculateGroupInventorySlots } from "../scripts/group-sheet/inventory.js";
import { queueStoredInventoryMutation } from "../scripts/libs/stored-inventory-queue.js";

class NativeSheet {
  constructor(actor) { this.actor = actor; this.isEditable = actor.isOwner; this.renders = 0; }
  async getData() { return {}; }
  async _updateObject(_event, data) { return this.actor.update(data); }
  render() { this.renders++; }
  _disableFields(form) { for (const control of form.controls) control.disabled = true; }
}
class Field { constructor(...args) { this.args = args; } }
let confirmCargo;
let cargoMenu;
globalThis.foundry = {
  utils: { escapeHTML: text => String(text).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;") },
  appv1: { sheets: { ActorSheet: NativeSheet } }, abstract: { TypeDataModel: class {} },
  data: { fields: Object.fromEntries(["NumberField", "SchemaField", "StringField", "ArrayField", "HTMLField"].map(name => [name, Field])) },
  applications: { handlebars: { renderTemplate: async (path, context) => JSON.stringify({ path, context }) },
    api: { DialogV2: { confirm: options => confirmCargo(options) } }, ux: { ContextMenu: class {
    constructor(root, selector, entries, options) { cargoMenu = { root, selector, entries, options, instance: this }; }
    _setPosition() {}
  }, TextEditor: { implementation: {
    getDragEventData: event => event.data,
    enrichHTML: async html => `<enriched>${html}</enriched>`,
  } } } },
};
globalThis.document = { createElement: () => ({
  set textContent(value) {
    this.innerHTML = String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;").replaceAll('"', "&quot;");
  },
}) };
const { MKBoatSheet, createBoatActor } = await import("../scripts/boat-sheet/sheet.js");
const { BoatDataModel, registerBoatDataModel } = await import("../scripts/boat-sheet/data-model.js");
const { registerBoatSheet } = await import("../scripts/boat-sheet/registration.js");
const { MKGroupSheet } = await import("../scripts/group-sheet/sheet.js");
const { MKBastionSheet } = await import("../scripts/bastion-sheet/sheet.js");
const translations = JSON.parse(readFileSync(new URL("../lang/en.json", import.meta.url), "utf8"));

function fixture() {
  const documents = new Map();
  const warnings = [];
  const prompts = [];
  confirmCargo = options => { prompts.push(options); return true; };
  cargoMenu = null;
  globalThis.game = {
    user: { id: "owner", isGM: false }, actors: new Map(),
    settings: { get: () => "dark" },
    i18n: { localize: key => translations[key] ?? key, format: (key, data) => Object.entries(data).reduce((s, [k, v]) => s.replace(`{${k}}`, v), translations[key] ?? key) },
  };
  globalThis.ui = { notifications: { warn: value => warnings.push(value), error: value => warnings.push(value) } };
  installStoredInventoryTransport();
  globalThis.CONST = { DOCUMENT_OWNERSHIP_LEVELS: { OWNER: 3 } };
  globalThis.fromUuid = async uuid => {
    const document = documents.get(uuid);
    if (document instanceof Error) throw document;
    return document;
  };
  globalThis.Item = { implementation: { fromDropData: async data => documents.get(data.uuid) } };
  let nextId = 0;

  function actor(id, type = BOAT_ACTOR_TYPE, owned = true) {
    const items = [];
    items.get = id => items.find(item => item.id === id);
    const value = {
      id, uuid: `Actor.${id}`, name: id, img: `${id}.webp`, documentName: "Actor", type, items,
      system: { attributes: { hp: { value: 20, max: 30 }, ac: { value: 14 } }, crew: [], crewCapacity: 5, cargoCapacity: 10, notes: "<p>Voyage</p>" },
      isOwner: owned, visible: true, updates: [],
      testUserPermission: () => owned,
      getFlag: () => false,
      sheet: { opens: 0, render() { this.opens++; } },
      async update(data) {
        this.updates.push(structuredClone(data));
        for (const [path, field] of Object.entries(data)) {
          const keys = path.split(".");
          let target = this;
          for (const key of keys.slice(0, -1)) target = target[key] ??= {};
          target[keys.at(-1)] = structuredClone(field);
        }
      },
      async createEmbeddedDocuments(type, data) {
        assert.equal(type, "Item");
        return data.map(raw => item(this, `loaded-${++nextId}`, raw.system?.quantity, raw.system?.slots?.slots_used, raw.name, {
          type: raw.type, system: raw.system,
        }));
      },
      async deleteEmbeddedDocuments(type, ids) {
        assert.equal(type, "Item");
        for (const id of ids) {
          const index = items.findIndex(item => item.id === id);
          if (index >= 0) { documents.delete(items[index].uuid); items.splice(index, 1); }
        }
      },
    };
    documents.set(value.uuid, value);
    game.actors.set(id, value);
    return value;
  }
  function item(parent = null, id = "supplies", quantity = 1, slots = 1, name = id, { type = "Basic", system = {} } = {}) {
    const model = Object.assign(new class {
      get isPhysical() { return type !== "Spell"; }
      get slotsUsed() { return Math.ceil(this.quantity / (this.slots?.per_slot || 1)) * (this.slots?.slots_used ?? 0); }
    }(), { quantity, slots: { per_slot: 1, slots_used: slots } }, structuredClone(system));
    const value = {
      id, uuid: parent ? `${parent.uuid}.Item.${id}` : `Item.${id}`, parent,
      name, documentName: "Item", type, img: "supply.webp", system: model,
      sheet: { opens: 0, render() { this.opens++; } },
      toObject() { return { _id: this.id, name: this.name, type: this.type, system: structuredClone(this.system) }; },
      toDragData() { return { type: "Item", uuid: this.uuid }; },
      async update(data) { this.system.quantity = data["system.quantity"]; },
    };
    parent?.items.push(value);
    documents.set(value.uuid, value);
    return value;
  }
  function event({ uuid, itemId, itemType, value, data, quantity, sourceQuantity } = {}) {
    const item = Array.from(documents.values()).find(doc => doc.documentName === "Item" && doc.id === itemId);
    const card = { dataset: { cargoItemId: itemId,
      itemQuantity: quantity ?? Math.min(item?.system.quantity ?? 1, item?.system.slots?.per_slot ?? 1),
      sourceQuantity: sourceQuantity ?? item?.system.quantity,
    } };
    return {
      preventDefault() {}, data,
      currentTarget: { value, dataset: { itemType }, closest: selector => selector === "[data-crew-uuid]"
        ? { dataset: { crewUuid: uuid } } : selector === "[data-boat-item-id]"
          ? { dataset: { boatItemId: itemId } } : card },
    };
  }
  const payload = (source, item, quantity = Math.min(item.system.quantity, item.system.slots?.per_slot ?? 1), sourceQuantity = item.system.quantity) => ({ type: "Item", uuid: item.uuid, "mk-shadowdark": { cargoTransfer: {
    sourceActorUuid: source.uuid, sourceItemId: item.id, sourceItemUuid: item.uuid,
    quantity, sourceQuantity,
  } } });
  return { actor, item, event, documents, warnings, payload, prompts,
    row: options => event(options).currentTarget.closest("[data-cargo-item-id]"),
  };
}

test("Boat schema provides independent hull stats, capacities, crew links and rich-text notes", () => {
  globalThis.CONFIG = { Actor: { dataModels: {} } };
  assert.equal(registerBoatDataModel(), true);
  assert.equal(CONFIG.Actor.dataModels[BOAT_ACTOR_TYPE], BoatDataModel);
  const schema = BoatDataModel.defineSchema();
  for (const key of ["attributes", "vesselType", "speed", "cost", "crewCapacity", "passengers", "cargoCapacity", "crew", "notes"]) assert.ok(schema[key]);
  assert.equal(schema.repairCostPerHp, undefined);
  assert.equal(schema.passengerCapacity, undefined);
  assert.equal(new BoatDataModel().passengerCapacity, 0);
  assert.equal(schema.cost.args[0].initial, 0);
  assert.equal(schema.cost.args[0].min, 0);
  assert.notEqual(schema.cost.args[0].integer, true);
  assert.equal(schema.crewCapacity.args[0].min, 0);
  assert.equal(schema.crew.args[0].args[0].actorUuid.args[0].blank, false);
  const manifest = JSON.parse(readFileSync(new URL("../module.json", import.meta.url), "utf8"));
  assert.deepEqual(manifest.documentTypes.Actor.boat.htmlFields, ["notes"]);
});

test("Boat creation requires a GM and creates a linked hull token without hard-coded vessel stats", async () => {
  const f = fixture();
  let created;
  globalThis.Actor = { create: async data => { created = data; return f.actor("boat"); } };
  assert.equal(await createBoatActor(), null);
  assert.equal(created, undefined);
  game.user.isGM = true;
  const boat = await createBoatActor({ name: "  Sea Sprite  ", folder: "ships" });
  assert.equal(created.type, BOAT_ACTOR_TYPE);
  assert.equal(created.name, "Sea Sprite");
  assert.equal(created.folder, "ships");
  assert.equal(created.prototypeToken.bar1.attribute, "attributes.hp");
  assert.equal(created.prototypeToken.actorLink, true);
  assert.equal(boat.sheet.opens, 1);
  assert.equal(created.system, undefined);
});

test("Boat registration publishes the sheet, type label and module API once", () => {
  fixture();
  const module = { api: { existing: true } };
  const registrations = [];
  globalThis.CONFIG = { Actor: { dataModels: {} } };
  game.modules = { get: id => { assert.equal(id, "mk-shadowdark"); return module; } };
  foundry.documents = { collections: { Actors: { registerSheet: (...args) => registrations.push(args) } } };
  assert.equal(registerBoatSheet(), true);
  assert.equal(registerBoatSheet(), true);
  assert.equal(registrations.length, 1);
  assert.equal(registrations[0][1], MKBoatSheet);
  assert.deepEqual(registrations[0][2].types, [BOAT_ACTOR_TYPE]);
  assert.equal(CONFIG.Actor.typeLabels[BOAT_ACTOR_TYPE], "TYPES.Actor.mk-shadowdark.boat");
  assert.equal(module.api.createBoatActor, createBoatActor);
  assert.equal(module.api.existing, true);
});

test("native Boat creation gets hull token defaults independently of Group Sheet availability", async () => {
  const hooks = new Map();
  globalThis.Hooks = { once: (name, callback) => hooks.set(name, callback), on: (name, callback) => hooks.set(name, callback) };
  await import("../scripts/boat-sheet/boat-sheet.js");
  let source;
  hooks.get("preCreateActor")({ type: BOAT_ACTOR_TYPE, updateSource: data => { source = data; } }, {});
  assert.equal(source["prototypeToken.actorLink"], true);
  assert.equal(source["prototypeToken.bar1.attribute"], "attributes.hp");
  assert.equal(source.img, "icons/svg/anchor.svg");
  source = null;
  hooks.get("preCreateActor")({ type: "NPC", updateSource: () => assert.fail() }, {});
  assert.equal(source, null);
});

test("crew links accept original Player/NPC actors and token drops, deduplicate, and exclude groups and boats", async () => {
  const f = fixture();
  const boat = f.actor("boat");
  const sheet = new MKBoatSheet(boat);
  const hero = f.actor("captain", "Player");
  const sailor = f.actor("sailor", "NPC");
  const dropCrew = data => sheet._onDrop({ ...f.event({ data }), target: { closest: () => ({ dataset: { boatRoster: "crew" } }) } });
  for (const linked of [hero, sailor, hero]) await dropCrew({ type: "Actor", uuid: linked.uuid });
  f.documents.set("Scene.harbor.Token.sailor", { documentName: "Token", actor: sailor });
  await dropCrew({ type: "Token", uuid: "Scene.harbor.Token.sailor" });
  assert.deepEqual(getBoatCrew(boat).map(entry => entry.actorUuid), [hero.uuid, sailor.uuid]);
  const group = f.actor("group", "Player");
  group.getFlag = () => true;
  for (const linked of [boat, group, f.actor("otherBoat")]) assert.equal(await sheet._addCrew({ uuid: linked.uuid }), false);
  assert.equal(hero.updates.length, 0);
  assert.equal(sailor.updates.length, 0);
});

test("crew roles and removals affect only the Boat; live names refresh and missing links stay removable", async () => {
  const f = fixture();
  const boat = f.actor("boat");
  const captain = f.actor("captain", "Player");
  const sheet = new MKBoatSheet(boat);
  await sheet._addCrew({ uuid: captain.uuid });
  await sheet._onCrewRole(f.event({ uuid: captain.uuid, value: "Captain" }));
  captain.name = "New name";
  const before = structuredClone(boat.system.crew);
  assert.equal((await buildBoatCrewData(boat))[0].name, "New name");
  assert.deepEqual(boat.system.crew, before);
  await sheet._onOpenCrew(f.event({ uuid: captain.uuid }));
  assert.equal(captain.sheet.opens, 1);
  captain.visible = false;
  assert.equal((await buildBoatCrewData(boat))[0].available, false);
  f.documents.set(captain.uuid, new Error("deleted compendium"));
  await sheet._onRemoveCrew(f.event({ uuid: captain.uuid }));
  assert.equal(boat.system.crew.length, 0);
  assert.equal(captain.updates.length, 0);
});

test("read-only viewers cannot change stats, crew or cargo and can still open available linked sheets", async () => {
  const f = fixture();
  const boat = f.actor("boat", BOAT_ACTOR_TYPE, false);
  const hero = f.actor("hero", "Player");
  const cargo = f.item(boat);
  boat.system.crew = [{ actorUuid: hero.uuid, name: hero.name, role: "Captain" }];
  const sheet = new MKBoatSheet(boat);
  await sheet._onDrop(f.event({ data: { type: "Actor", uuid: hero.uuid } }));
  await sheet._onRemoveCrew(f.event({ uuid: hero.uuid }));
  await sheet._onCrewRole(f.event({ uuid: hero.uuid, value: "Other" }));
  await sheet._onTrashCargoCard(f.row({ itemId: cargo.id }));
  await sheet._updateObject({}, { "system.attributes.ac.value": 20 });
  assert.equal(boat.updates.length, 0);
  assert.equal(boat.items.length, 1);
  await sheet._onOpenCrew(f.event({ uuid: hero.uuid }));
  assert.equal(hero.sheet.opens, 1);
  assert.equal((await sheet.getData()).mk.canEdit, false);
  assert.equal((await sheet.getData()).mk.notesHTML, "<enriched><p>Voyage</p></enriched>");
});

test("editable hull stats validate integers, clamp HP after a maximum reduction, and preserve independent capacities", async () => {
  const f = fixture();
  const boat = f.actor("boat");
  const sheet = new MKBoatSheet(boat);
  await sheet._updateObject({}, { "system.attributes.hp.max": "8", "system.speed": "Near (sailing)", "system.crewCapacity": "7" });
  assert.equal(boat.system.attributes.hp.value, 8);
  assert.equal(boat.system.crewCapacity, 7);
  assert.equal(boat.system.cargoCapacity, 10);
  assert.equal(boat.system.speed, "Near (sailing)");
  for (const value of [-1, "bad", 1.5]) await sheet._updateObject({}, { "system.attributes.ac.value": value });
  assert.equal(boat.updates.length, 1);
});

test("ship costs accept fractional gp, reject invalid amounts and preserve hull, crew and inventory", async () => {
  const f = fixture();
  const boat = f.actor("boat");
  f.item(boat);
  boat.system.crew = [{ actorUuid: "Actor.captain", name: "Captain", role: "Captain" }];
  const before = structuredClone(boat.system);
  const sheet = new MKBoatSheet(boat);
  await sheet._updateObject({}, { "system.cost": "2500.5" });
  assert.equal(boat.system.cost, 2500.5);
  assert.deepEqual(boat.system.attributes, before.attributes);
  assert.deepEqual(boat.system.crew, before.crew);
  assert.equal(boat.items.length, 1);
  for (const value of [-1, "bad", Infinity, NaN]) await sheet._updateObject({}, { "system.cost": value });
  assert.equal(boat.updates.length, 1);
  assert.equal(f.warnings.length, 4);
  await sheet._updateObject({}, { "system.cost": "0" });
  assert.equal(boat.system.cost, 0);
});

function mockBoatDialog(t, dialog) {
  const original = foundry.applications.api.DialogV2;
  foundry.applications.api.DialogV2 = dialog;
  t.after(() => { foundry.applications.api.DialogV2 = original; });
}

test("GM repairs floor ship cost per maximum hull HP before pricing each repair and reject stale quotes", async t => {
  const f = fixture();
  const boat = f.actor("ship");
  boat.system.cost = 89.99;
  boat.system.repairCostPerHp = 99; // Legacy stored rates do not affect quotes.
  const sheet = new MKBoatSheet(boat);
  let preview;
  mockBoatDialog(t, {
    prompt: async config => {
      const input = { validity: { valid: true }, valueAsNumber: 3, addEventListener(_event, update) { update(); } };
      const out = {};
      config.render(null, { element: { querySelector: selector => selector === "[data-repair-price]" ? out : input } });
      preview = out.textContent;
      return config.ok.callback(null, { form: { elements: { hp: input } } });
    }
  });
  assert.equal(await sheet._onRepairHull(), false);
  game.user.isGM = true;
  assert.equal((await sheet.getData()).mk.repairEstimate, "10 HP missing · 20 gp to repair");
  assert.equal(await sheet._onRepairHull(), true);
  assert.match(preview, /Repair cost: 6 gp/);
  assert.deepEqual(boat.updates, [{ "system.attributes.hp.value": 23 }]);
  foundry.applications.api.DialogV2.prompt = () => { boat.system.cost = 90; return 2; };
  assert.equal(await sheet._onRepairHull(), false);
  assert.equal(boat.system.attributes.hp.value, 23);
  assert.equal((await sheet.getData()).mk.repairEstimate, "7 HP missing · 21 gp to repair");
  boat.system.attributes.hp.max = 100;
  assert.equal((await sheet.getData()).mk.repairEstimate, "77 HP missing · 0 gp to repair");
  boat.system.attributes.hp = { value: 0, max: 0 };
  assert.equal((await sheet.getData()).mk.repairEstimate, "");
  assert.equal(await sheet._onRepairHull(), false);
});

test("passenger drops and roster moves preserve the actor and crew role and count each person once", async () => {
  const f = fixture();
  const boat = f.actor("boat");
  boat.system.passengerCapacity = 1;
  const sailor = f.actor("sailor", "NPC");
  const sheet = new MKBoatSheet(boat);
  const drop = roster => sheet._onDrop({ ...f.event({ data: { type: "Actor", uuid: sailor.uuid } }),
    target: { closest: () => ({ dataset: { boatRoster: roster } }) } });
  await drop("passengers");
  await drop("passengers");
  assert.equal((await sheet.getData()).mk.passengers.length, 1);
  const move = f.event({ uuid: sailor.uuid });
  move.currentTarget.closest = selector => ({ dataset: selector === "[data-crew-uuid]" ? { crewUuid: sailor.uuid } : { boatRoster: "passengers" } });
  await sheet._onMoveAboard(move);
  await sheet._onCrewRole(f.event({ uuid: sailor.uuid, value: "Pilot" }));
  await drop("passengers");
  assert.deepEqual(boat.system.crew, []);
  assert.deepEqual(boat.system.passengers, [{ actorUuid: sailor.uuid, name: sailor.name, role: "helmsman" }]);
  await sheet._onOpenCrew(move);
  assert.equal(sailor.sheet.opens, 1);
  await sheet._onRemoveCrew(move);
  assert.equal(boat.system.passengers.length, 0);
  await sheet._onUndoDisembark({ currentTarget: { dataset: { actorUuid: sailor.uuid } } });
  assert.deepEqual(boat.system.passengers, [{ actorUuid: sailor.uuid, name: sailor.name, role: "helmsman" }]);
  assert.equal(sailor.updates.length, 0);
});

test("Boat Effects separates conditions and Effect items from cargo and includes transferred active effects", async () => {
  const f = fixture();
  const boat = f.actor("ship");
  const condition = f.item(boat, "listing", 1, 1, "Listing", { type: "Effect", system: { category: "condition" } });
  const effect = f.item(boat, "ward", 1, 1, "Ward", { type: "Effect", system: { category: "effect" } });
  const own = { uuid: "Actor.ship.ActiveEffect.direct", disabled: true };
  const transferred = { uuid: effect.uuid + ".ActiveEffect.ward" };
  boat.allApplicableEffects = function* () { yield own; yield transferred; yield { isSuppressed: true }; };
  const predefined = { magical: { key: "magical", name: "Magical Attacks" } };
  const creations = [];
  game.shadowdark = { effects: {
    getPredefinedEffectsList: async () => predefined,
    createPredefinedEffect: (actor, key) => creations.push([actor, key]),
  } };
  const sheet = new MKBoatSheet(boat);
  const data = await sheet.getData();
  assert.deepEqual(data.effects.effect.items, [effect]);
  assert.deepEqual(data.effects.condition.items, [condition]);
  assert.deepEqual(data.activeEffects, [own, transferred]);
  assert.deepEqual(data.predefinedEffects, predefined);
  assert.deepEqual(data.mk.cargo.items, []);
  const event = { target: { name: "predefinedEffects", value: "magical" } };
  await sheet._onChangeInput(event);
  sheet.isEditable = false;
  await sheet._onChangeInput(event);
  assert.deepEqual(creations, [[boat, "magical"]]);
});

test("dropping an Effect on a Boat copies it without moving stock and enforces the NPC round-duration rule", async () => {
  const f = fixture();
  const boat = f.actor("ship");
  boat.system.cargoCapacity = 0;
  const effect = f.item(null, "ward", 1, 5, "Ward", { type: "Effect", system: { category: "effect", duration: { type: "rounds" } } });
  const sheet = new MKBoatSheet(boat);
  const drop = () => sheet._onDrop(f.event({ data: { type: "Item", uuid: effect.uuid } }));
  assert.equal(await drop(), false);
  game.combat = {};
  await drop();
  const data = await sheet.getData();
  assert.equal(data.effects.effect.items.length, 1);
  assert.equal(data.mk.cargo.used, 0);
  assert.equal(effect.system.quantity, 1);
});

test("Boat active-effect controls delegate to Shadowdark for the boat and recheck permission on click", async () => {
  const f = fixture();
  const boat = f.actor("ship");
  const sheet = new MKBoatSheet(boat);
  const calls = [];
  game.shadowdark = { effects: { onManageActiveEffect: async (event, owner) => calls.push([event.currentTarget.dataset.action, owner]) } };
  const handlers = new Map();
  sheet._activateEffectControls({ find: selector => ({ on: (_event, handler) => handlers.set(selector, handler) }) });
  const click = action => handlers.get(".effect-control")({ currentTarget: { dataset: { action } } });
  const actions = ["create", "edit", "toggle", "toggle-situational", "delete"];
  for (const action of actions) click(action);
  sheet.isEditable = false;
  click("delete");
  assert.deepEqual(calls, actions.map(action => [action, boat]));
  handlers.get("[data-action='hide-section']")();
  assert.equal((await sheet.getData()).hiddenSections.activeEffects, false);
});

test("disembark undo restores the original position and role and respects reboarding and ownership", async () => {
  const f = fixture();
  const boat = f.actor("boat");
  const sheet = new MKBoatSheet(boat);
  const people = ["Alice", "Pilot", "Zed"].map(name => ({ actorUuid: f.actor(name, "Player").uuid, name, role: name }));
  boat.system.crew = [...people];
  const uuid = people[1].actorUuid;
  const remove = () => sheet._onRemoveCrew(f.event({ uuid }));
  const undo = () => sheet._onUndoDisembark({ currentTarget: { dataset: { actorUuid: uuid } } });
  await remove();
  assert.deepEqual((await sheet.getData()).mk.lastDisembarked, people[1]);
  sheet.isEditable = false;
  assert.equal(await undo(), false);
  sheet.isEditable = true;
  assert.equal(await undo(), true);
  assert.deepEqual(boat.system.crew, people);
  assert.equal(await undo(), false);
  await remove();
  await sheet._placeAboard(uuid, "Pilot", "passengers");
  assert.equal((await sheet.getData()).mk.lastDisembarked, null);
  assert.equal(await undo(), false);
  assert.equal(boat.system.passengers.length, 1);
});

test("Overview counts everyone aboard and carries only expanded details into the next render", async () => {
  const f = fixture();
  const boat = f.actor("boat");
  const sheet = new MKBoatSheet(boat);
  const people = ["A", "B", "C"].map(name => ({ actorUuid: f.actor(name, "Player").uuid, name }));
  boat.system.crew = [people[0]];
  boat.system.passengers = people.slice(1);
  f.item(boat, "port", 1, 0, "Port", { type: "NPC Attack" });
  f.item(boat, "stern", 1, 0, "Stern", { type: "NPC Attack" });
  sheet.form = { querySelectorAll(selector) {
    assert.equal(selector, "details[data-boat-detail][open]");
    return ["item-stern"].map(boatDetail => ({ dataset: { boatDetail } }));
  } };
  const { mk } = await sheet.getData();
  assert.equal(mk.aboardCount, 3);
  assert.equal(mk.passengerOverCapacity, "");
  assert.equal(mk.passengerCapacity, 30);
  assert.deepEqual(mk.itemSections[0].items.map(item => item.detailsOpen), [false, true]);
  boat.system.passengerCapacity = 1;
  assert.equal((await sheet.getData()).mk.passengerOverCapacity, "");
  boat.system.passengers = Array.from({ length: 31 }, (_, i) => ({ actorUuid: `Actor.person${i}` }));
  assert.equal((await sheet.getData()).mk.passengerOverCapacity, "1 passenger over capacity.");
});

test("maximum hull HP limits individual and active-party passengers, including old boats", async () => {
  const f = fixture();
  const boat = f.actor("ship");
  boat.system.passengerCapacity = 20;
  boat.system.attributes.hp.max = 10;
  const sheet = new MKBoatSheet(boat);
  const people = Array.from({ length: 12 }, (_, i) => f.actor(`person${i}`, i ? "Player" : "NPC"));
  const party = f.actor("party", "Player");
  const members = people.map(person => person.uuid);
  let active = members.slice(0, 11);
  party.getFlag = (_scope, key) => key === "isGroup" || { members, activeMembers: active };
  await sheet._addCrew({ uuid: people[0].uuid }, "crew");
  await sheet._onDrop({ ...f.event(), dataTransfer: { getData: name => name === "text/plain" ? people[1].uuid : "" } });
  assert.equal(getBoatCrew(boat, "passengers").length, 1);
  assert.equal(await sheet._addCrew({ uuid: party.uuid }, "passengers"), true);
  assert.equal(getBoatCrew(boat, "passengers").length, 10);
  assert.equal(getBoatCrew(boat).length, 1);
  const before = structuredClone(boat.system);
  active = members;
  assert.equal(await sheet._addCrew({ uuid: party.uuid }, "passengers"), false);
  assert.equal(await sheet._addCrew({ uuid: people[0].uuid }, "passengers"), false);
  assert.equal(await sheet._addCrew({ uuid: people[11].uuid }, "passengers"), false);
  assert.deepEqual(boat.system, before);
});

test("Crew Property boats require their configured minimum and stop below it", async () => {
  const f = fixture();
  const boat = f.actor("cutter");
  const sailor = f.actor("sailors", "NPC");
  const sheet = new MKBoatSheet(boat);
  boat.system.speed = "7 knots";
  boat.system.minimumCrew = 3;
  f.item(boat, "crew-property", 1, 0, "Crew (C)", { type: "Property" });
  boat.system.passengers = [{ actorUuid: "Actor.passenger" }];
  await sheet._addCrew({ uuid: sailor.uuid }, "crew");
  const crew = value => sheet._onCrewQuantity(f.event({ uuid: sailor.uuid, value }));
  await crew(2);
  let { mk } = await sheet.getData();
  assert.equal(mk.crewCount, 2);
  assert.equal(mk.aboardCount, 3);
  assert.equal(mk.minimumCrew, 3);
  assert.equal(mk.shortCrew, true);
  assert.equal(mk.effectiveSpeed, "Cannot move");
  assert.equal(boat.system.speed, "7 knots");
  assert.equal(await sheet._placeAboard(sailor.uuid, sailor.name, "passengers"), false);
  await crew(3);
  mk = (await sheet.getData()).mk;
  assert.equal(mk.shortCrew, false);
  assert.equal(mk.effectiveSpeed, "7 knots");
  boat.system.speed = "Near (sailing)";
  boat.system.minimumCrew = 3;
  assert.equal((await sheet.getData()).mk.shortCrew, false);
  await crew(2);
  assert.equal((await sheet.getData()).mk.effectiveSpeed, "Cannot move");
  boat.system.minimumCrew = 0;
  assert.equal((await sheet.getData()).mk.shortCrew, false);
});

test("Crew movement hooks block position changes only, without modifying rolls", async t => {
  const f = fixture();
  const boat = f.actor("cutter");
  boat.system.minimumCrew = 4;
  const sailor = f.actor("sailor", "NPC");
  boat.system.crew = [{ actorUuid: sailor.uuid, quantity: 3 }];
  const property = f.item(boat, "crew", 1, 0, "Crew (C)", { type: "Property" });
  const handlers = new Map();
  const previous = globalThis.Hooks;
  t.after(() => { globalThis.Hooks = previous; });
  globalThis.Hooks = { on: (hook, handler) => handlers.set(hook, handler) };
  const { registerBoatMovement } = await import("../scripts/boat-sheet/movement.js");
  registerBoatMovement();
  assert.deepEqual([...handlers.keys()], ["preUpdateToken"]);
  const move = handlers.get("preUpdateToken");
  const token = { actor: boat, x: 0, y: 0 };
  assert.equal(move(token, { x: 100 }), false);
  assert.equal(move(token, { rotation: 90 }), undefined);
  assert.equal(move(token, { x: 0 }), undefined);
  boat.system.crew[0].quantity = 4;
  assert.equal(move(token, { x: 100 }), undefined);
  boat.system.crew = [];
  await boat.deleteEmbeddedDocuments("Item", [property.id]);
  assert.equal(move(token, { x: 100 }), undefined);
  assert.equal((await new MKBoatSheet(boat).getData()).mk.shortCrew, false);
});

test("Boat cargo menus expose Edit and Delete without a transfer action", () => {
  const f = fixture();
  const boat = f.actor("boat");
  const item = f.item(boat, "rope", 8);
  const sheet = new MKBoatSheet(boat);
  sheet._activateCargoContextMenu({ nodeType: 1 });
  assert.deepEqual(cargoMenu.entries.map(entry => entry.name), ["MK_SHADOWDARK.storedInventory.edit", "MK_SHADOWDARK.storedInventory.delete"]);
  cargoMenu.entries[0].callback(f.row({ itemId: item.id }));
  assert.equal(item.sheet.opens, 1);
  assert.equal(sheet._onTransferCargo, undefined);
  assert.equal(sheet._onCargoAction, undefined);
  const template = readFileSync(new URL("../templates/boat-sheet.hbs", import.meta.url), "utf8");
  assert.doesNotMatch(template, /data-operation="transfer"|boat\.transfer/);
});

test("Crew Properties drop into Overview without cargo cost and passengers can hold Marine roles", async () => {
  const f = fixture();
  const boat = f.actor("vessel");
  const sheet = new MKBoatSheet(boat);
  boat.system.cargoCapacity = 0;
  boat.system.minimumCrew = 6;
  const property = f.item(null, "crew", 1, 0, "Crew (C)", { type: "Property" });
  assert.ok(await sheet._onDrop(f.event({ data: property.toDragData() })));
  const marine = f.actor("marine", "NPC");
  await sheet._addCrew({ uuid: marine.uuid }, "passengers");
  await sheet._onCrewRole({ currentTarget: { value: "marine", closest: selector => ({ dataset: selector === "[data-boat-roster]"
    ? { boatRoster: "passengers" } : { crewUuid: marine.uuid } }) } });
  const data = (await sheet.getData()).mk;
  assert.equal(data.cargo.used, 0);
  assert.equal(data.itemSections.find(section => section.key === "properties").items.length, 1);
  assert.equal(data.passengers[0].role, "marine");
  assert.equal(data.crewCount, 0);
  assert.equal(data.minimumCrew, 6);
  assert.equal(data.canMove, false);
  await sheet._updateObject({}, { "system.minimumCrew": "2" });
  assert.equal(boat.system.minimumCrew, 2);
  assert.equal(marine.items.length, 0);
});

test("Boat Overview groups native attacks and features, enriches descriptions and keeps them out of cargo", async () => {
  const f = fixture();
  const boat = f.actor("boat");
  f.item(boat, "crate", 1, 2);
  const attack = f.item(boat, "ram", 1, 5, "Ram", { type: "NPC Attack", system: {
    attack: { num: 1 }, bonuses: { attackBonus: 3, damageBonus: 2 },
    ranges: ["close"], damage: { value: "2d6", special: "Hull breach" },
  } });
  attack.getPropertyItems = async () => [null, { name: "Magical" }];
  f.item(boat, "broadside", 1, 5, "Broadside", { type: "NPC Special Attack", system: {
    description: "<p>All targets in a line.</p>", bonuses: { attackBonus: 0 },
  } });
  f.item(boat, "keel", 1, 5, "Reinforced keel", { type: "NPC Feature", system: {
    description: "<p>Resists storms.</p>",
  } });
  const data = (await new MKBoatSheet(boat).getData()).mk;
  assert.equal(data.cargo.used, 2);
  assert.deepEqual(data.cargo.items.map(item => item.id), ["crate"]);
  assert.deepEqual(data.itemSections.map(section => section.items.length), [1, 1, 1, 0]);
  const ram = data.itemSections[0].items[0];
  assert.deepEqual(ram.attack, { count: 1, name: "Ram", bonus: "+3", damage: "2d6+2 + Hull breach" });
  assert.equal(ram.display, "");
  assert.equal(ram.properties, "Melee • close • 2d6+2 + Hull breach • Magical");
  const special = JSON.parse(data.itemSections[1].items[0].display);
  assert.equal(special.path, "systems/shadowdark/templates/_partials/npc-special-attack.hbs");
  assert.equal(special.context.attackBonus, 0);
  assert.match(special.context.description, /All targets in a line/);
  assert.equal(data.itemSections[2].items[0].descriptionHTML, "<enriched><p>Resists storms.</p></enriched>");
  assert.equal(boat.updates.length, 0);
});

test("Boat special attacks use NPC roll or chat behavior and features post their native item card", async () => {
  const f = fixture();
  const boat = f.actor("boat");
  const sheet = new MKBoatSheet(boat);
  const cards = [], rolls = [];
  game.shadowdark = { chat: { showItemCard: uuid => cards.push(uuid) } };
  boat.system.rollAttack = (id, config) => rolls.push([id, config.skipPrompt]);
  const passive = f.item(boat, "smoke", 1, 0, "Smoke", { type: "NPC Special Attack" });
  const active = f.item(boat, "grapple", 1, 0, "Grapple", { type: "NPC Special Attack", system: { bonuses: { attackBonus: -1 } } });
  const feature = f.item(boat, "plating", 1, 0, "Plating", { type: "NPC Feature" });
  for (const item of [passive, active, feature]) {
    const event = { ...f.event({ itemId: item.id }), shiftKey: true };
    await sheet._onDisplayFeature(event);
    await sheet._onRollBoatAttack(event);
  }
  assert.deepEqual(cards, [passive.uuid, feature.uuid]);
  assert.deepEqual(rolls, [[active.id, true]]);
  sheet.isEditable = false;
  assert.equal(await sheet._onDisplayFeature(f.event({ itemId: feature.id })), false);
  assert.equal(cards.length, 2);
});

test("NPC row context actions edit and delete only a current, owned Boat ability", async () => {
  const f = fixture();
  const boat = f.actor("boat");
  const sheet = new MKBoatSheet(boat);
  const feature = f.item(boat, "reinforced", 1, 0, "Reinforced", { type: "NPC Feature" });
  const cargo = f.item(boat, "crate");
  const row = { dataset: { boatItemId: feature.id } };
  const html = { 0: {}, find: () => ({ attr() {}, on() {} }) };
  sheet._activateAbilityControls(html);
  const [edit, remove] = cargoMenu.entries;
  assert.equal(edit.condition({ dataset: { boatItemId: cargo.id } }), false);
  assert.equal(edit.condition(row), true);
  edit.callback(row);
  assert.equal(feature.sheet.opens, 1);
  sheet.isEditable = false;
  assert.equal(remove.condition(row), false);
  await remove.callback(row);
  assert.equal(boat.items.get(feature.id), feature);
  sheet.isEditable = true;
  await remove.callback(row);
  assert.equal(boat.items.get(feature.id), undefined);
  assert.equal(boat.items.get(cargo.id), cargo);
});

test("native boat ability drops copy source items even at zero cargo capacity and reject self drops", async () => {
  const f = fixture();
  const boat = f.actor("boat");
  boat.system.cargoCapacity = 0;
  const npc = f.actor("vessel", "NPC");
  const sheet = new MKBoatSheet(boat);
  for (const type of ["NPC Attack", "NPC Special Attack", "NPC Feature"]) {
    const item = f.item(npc, type, 1, 0, type, { type, system: { description: `<p>${type}</p>` } });
    assert.ok(await sheet._onDrop(f.event({ data: item.toDragData() })));
  }
  assert.equal(npc.items.length, 3);
  assert.equal(boat.items.length, 3);
  assert.equal(boat.items[0].system.description, "<p>NPC Attack</p>");
  assert.equal(await sheet._onDrop(f.event({ data: boat.items[0].toDragData() })), false);
  assert.equal(boat.items.length, 3);
  assert.deepEqual((await sheet.getData()).mk.cargo.items, []);
});

test("boat abilities use native editors, owner-only creation and rolls, and confirmed removal", async () => {
  const f = fixture();
  const boat = f.actor("boat");
  const sheet = new MKBoatSheet(boat);
  const event = f.event({ itemType: "NPC Attack" });
  const created = sheet._onCreateBoatItem(event);
  event.currentTarget = null;
  const attack = await created;
  assert.equal(attack.name, "New Ship Attack");
  assert.equal(attack.sheet.opens, 1);
  await sheet._onOpenBoatItem(f.event({ itemId: attack.id }));
  assert.equal(attack.sheet.opens, 2);
  assert.equal(await sheet._onCreateBoatItem(f.event({ itemType: "Weapon" })), false);
  const rolls = [];
  boat.system.rollAttack = async (...args) => rolls.push(args);
  await sheet._onRollBoatAttack(f.event({ itemId: attack.id }));
  assert.deepEqual(rolls, [[attack.id, { skipPrompt: false }]]);
  sheet.isEditable = false;
  await sheet._onCreateBoatItem(f.event({ itemType: "NPC Feature" }));
  await sheet._onRemoveBoatItem(f.event({ itemId: attack.id }));
  await sheet._onRollBoatAttack(f.event({ itemId: attack.id }));
  await sheet._updateObject({}, { "system.cost": 99 });
  await sheet._onOpenBoatItem(f.event({ itemId: attack.id }));
  assert.equal(attack.sheet.opens, 3);
  assert.equal(boat.items.length, 1);
  assert.equal(rolls.length, 1);
  assert.equal(boat.updates.length, 0);
  sheet.isEditable = true;
  confirmCargo = () => false;
  await sheet._onRemoveBoatItem(f.event({ itemId: attack.id }));
  assert.equal(boat.items.length, 1);
  confirmCargo = () => true;
  await sheet._onRemoveBoatItem(f.event({ itemId: attack.id }));
  assert.equal(boat.items.length, 0);
});

test("Boat attack rolls delegate to the registered NPC pipeline with Boat context and reject cargo", async () => {
  const f = fixture();
  const boat = f.actor("boat");
  const attack = f.item(boat, "ram", 1, 0, "Ram", { type: "NPC Attack" });
  const feature = f.item(boat, "keel", 1, 0, "Keel", { type: "NPC Feature" });
  const cargo = f.item(boat, "crate");
  const model = new BoatDataModel();
  model.parent = boat;
  const contexts = [];
  CONFIG.Actor.dataModels.NPC = class {
    async rollAttack(id, config) {
      contexts.push(this);
      config.itemId = id;
      await this.rollConfigGenerators.attack(config);
      return config;
    }
    async _generateAttackConfig(config) { config.actorUuid = this.parent.uuid; }
  };
  assert.deepEqual(await model.rollAttack(attack.id, { skipPrompt: true }), {
    itemId: attack.id, actorUuid: boat.uuid, skipPrompt: true,
  });
  assert.equal(contexts[0], model);
  assert.equal(await model.rollAttack(feature.id), false);
  assert.equal(await model.rollAttack(cargo.id), false);
  assert.equal(await model.rollAttack("missing"), false);
  delete CONFIG.Actor.dataModels.NPC;
});

test("cargo deposits move owned actor stacks, copy world items, reject duplicate drops and honor gear-slot limits", async () => {
  const f = fixture();
  const boat = f.actor("boat");
  const hero = f.actor("hero", "Player");
  const supplies = f.item(hero, "supplies", 3, 2);
  const loaded = await storeBoatCargo(boat, supplies);
  assert.ok(loaded);
  assert.equal(hero.items.length, 0);
  assert.equal(boat.items[0].system.quantity, 3);
  assert.equal(await storeBoatCargo(boat, supplies), false);
  const world = f.item(null, "crate", 1, 2);
  assert.ok(await storeBoatCargo(boat, world));
  assert.ok(f.documents.has(world.uuid));
  const tooLarge = f.item(null, "anchor", 1, 3);
  assert.equal(await storeBoatCargo(boat, tooLarge), false);
  assert.equal(boat.items.length, 2);
});

test("Boat cargo card costs and totals match Group Inventory rules on live item models", async () => {
  const cases = [
    { quantity: 3, slots: 2, expected: 6 },
    { quantity: 45, system: { slots: { per_slot: 20, slots_used: 2, free_carry: 1 } }, expected: 4 },
    { quantity: 20, system: { slots: { per_slot: 20, slots_used: 1, free_carry: 1 } }, expected: 0 },
    { slots: 0, expected: 0 },
    { quantity: 3, system: { stashed: true }, expected: 0 },
    { type: "Spell", expected: 0 },
  ];
  for (const [index, { quantity = 1, slots = 1, type, system, expected }] of cases.entries()) {
    const f = fixture();
    const boat = f.actor(`boat-${index}`);
    const item = f.item(boat, "gear", quantity, slots, "Cargo", { type, system });
    const cargo = (await new MKBoatSheet(boat).getData()).mk.cargo;
    assert.equal(cargo.used, expected);
    assert.equal(cargo.items.reduce((sum, card) => sum + card.slots, 0), expected);
    assert.equal(cargo.used, calculateGroupInventorySlots(boat).total);
    assert.equal(item.system.quantity, quantity);
    assert.equal(Object.hasOwn(item.system, "isPhysical"), false);
  }
});

test("stack-aware Boat drops load ordinary stacks and unload only the selected card", async () => {
  const f = fixture();
  const boat = f.actor("boat");
  boat.system.cargoCapacity = 2;
  const hero = f.actor("hero", "Player");
  const arrows = f.item(hero, "arrows", 45, 1, "Arrows", {
    system: { slots: { per_slot: 20, slots_used: 1, free_carry: 1 } },
  });
  const sheet = new MKBoatSheet(boat);
  assert.ok(await sheet._onDrop(f.event({ data: arrows.toDragData() })));
  assert.equal(hero.items.length, 0);
  const cargo = boat.items[0];
  assert.equal(cargo.system.quantity, 45);
  assert.equal((await sheet.getData()).mk.cargo.used, 2);
  assert.deepEqual((await sheet.getData()).mk.cargo.items.map(card => card.quantity), [45]);
  const received = await transferVaultItemToActor(hero, f.payload(boat, cargo));
  assert.equal(received.system.quantity, 20);
  assert.deepEqual(received.system.slots, { per_slot: 20, slots_used: 1, free_carry: 1 });
  assert.equal(cargo.system.quantity, 25);
  assert.equal((await sheet.getData()).mk.cargo.used, 1);
});

test("zero-slot cargo loads and unloads by card at zero capacity without bypassing ownership", async () => {
  for (const options of [{ system: { stashed: true } }, { type: "Spell" }, { system: { slots: { slots_used: 0 } } }]) {
    const f = fixture();
    const boat = f.actor("boat");
    boat.system.cargoCapacity = 0;
    const hero = f.actor("hero", "Player");
    const item = f.item(hero, "gear", 3, 1, "Cargo", options);
    const sheet = new MKBoatSheet(boat);
    assert.ok(await sheet._onDrop(f.event({ data: item.toDragData() })));
    assert.equal(hero.items.length, 0);
    const cargo = boat.items[0];
    assert.equal(cargo.system.quantity, 3);
    assert.equal((await sheet.getData()).mk.cargo.used, 0);
    const unowned = f.actor("other", "Player", false);
    assert.equal(await transferVaultItemToActor(unowned, f.payload(boat, cargo)), null);
    assert.equal(boat.items.length, 1);
    const received = await transferVaultItemToActor(hero, f.payload(boat, cargo));
    assert.equal(received.system.quantity, 1);
    assert.equal(cargo.system.quantity, 2);
    assert.equal(boat.items.length, 1);
  }
});

test("cargo refuses unowned sources and rolls back destination cargo when source removal fails", async () => {
  const f = fixture();
  const boat = f.actor("boat");
  const hidden = f.actor("other", "Player", false);
  assert.equal(await storeBoatCargo(boat, f.item(hidden)), false);
  const hero = f.actor("hero", "Player");
  const supplies = f.item(hero);
  hero.deleteEmbeddedDocuments = async () => { throw new Error("delete failed"); };
  await assert.rejects(storeBoatCargo(boat, supplies), /delete failed/);
  assert.equal(boat.items.length, 0);
  assert.equal(hero.items.length, 1);
});

test("discarding cargo removes only the selected card, including from an overloaded hold", async () => {
  const f = fixture();
  const boat = f.actor("boat");
  const cargo = f.item(boat, "supply", 3, 2);
  const sheet = new MKBoatSheet(boat);
  boat.system.cargoCapacity = 2;
  assert.equal((await sheet.getData()).mk.cargo.overCapacity, true);
  const oldCard = f.row({ itemId: cargo.id });
  assert.equal(await sheet._onTrashCargoCard(oldCard), true);
  assert.equal(cargo.system.quantity, 2);
  assert.equal(await sheet._onTrashCargoCard(oldCard), false, "A stale card must not discard another item");
  assert.equal(boat.items.length, 1);
  await sheet._onTrashCargoCard(f.row({ itemId: cargo.id }));
  assert.equal((await sheet.getData()).mk.cargo.overCapacity, false);
  await sheet._onTrashCargoCard(f.row({ itemId: cargo.id }));
  assert.equal(boat.items.length, 0);
  assert.equal(f.prompts.length, 3);
});

test("confirmed Boat trash removes only an ordinary, full ammunition, or final partial card", async () => {
  for (const [quantity, perSlot, count] of [[3, 1, 1], [45, 20, 20], [45, 20, 5], [5, 20, 5]]) {
    const f = fixture();
    const boat = f.actor("boat");
    const item = f.item(boat, "cargo", quantity, 1, '<img src=x onerror="bad()">', {
      system: { slots: { per_slot: perSlot, slots_used: 1 } },
    });
    const sheet = new MKBoatSheet(boat);
    assert.equal(await sheet._onTrashCargoCard(f.row({ itemId: item.id, quantity: count })), true);
    if (quantity === count) assert.equal(boat.items.length, 0);
    else assert.equal(item.system.quantity, quantity - count);
    assert.equal(f.prompts.length, 1);
    assert.ok(f.prompts[0].content.includes("&lt;img"));
    assert.ok(f.prompts[0].content.includes(`× ${count}`));
    assert.doesNotMatch(f.prompts[0].content, /<img/);
    assert.equal(f.prompts[0].no.default, true);
    assert.equal(f.prompts[0].yes.label, "Delete");
  }
});

test("cancelling Boat trash confirmation leaves all cargo untouched", async () => {
  const f = fixture();
  const boat = f.actor("boat");
  const item = f.item(boat, "cargo", 3);
  confirmCargo = () => false;
  assert.equal(await new MKBoatSheet(boat)._onTrashCargoCard(f.row({ itemId: item.id })), false);
  assert.equal(item.system.quantity, 3);
  assert.equal(boat.items.length, 1);
});

test("Boat trash rechecks inventory and permissions after confirmation", async () => {
  for (const change of ["quantity", "owner", "editable"]) {
    const f = fixture();
    const boat = f.actor("boat");
    const item = f.item(boat, "cargo", 3);
    const sheet = new MKBoatSheet(boat);
    confirmCargo = () => {
      if (change === "quantity") item.system.quantity = 2;
      if (change === "owner") boat.testUserPermission = () => false;
      if (change === "editable") sheet.isEditable = false;
      return true;
    };
    assert.equal(await sheet._onTrashCargoCard(f.row({ itemId: item.id })), false);
    assert.equal(item.system.quantity, change === "quantity" ? 2 : 3);
    assert.equal(boat.items.length, 1);
    assert.equal(f.warnings.length, 1);
  }
});

test("a card transferred while its trash confirmation is open cannot be removed again", async () => {
  const f = fixture();
  const boat = f.actor("boat");
  const item = f.item(boat, "cargo", 3);
  const hero = f.actor("hero", "Player");
  let answer;
  confirmCargo = () => new Promise(resolve => { answer = resolve; });
  const trash = new MKBoatSheet(boat)._onTrashCargoCard(f.row({ itemId: item.id }));
  assert.ok(await transferVaultItemToActor(hero, f.payload(boat, item)));
  answer(true);
  assert.equal(await trash, false);
  assert.equal(item.system.quantity, 2);
  assert.equal(hero.items[0].system.quantity, 1);
});

test("editable Boat owners receive the native right-click menu while observers cannot trash", async () => {
  const f = fixture();
  const boat = f.actor("boat");
  const item = f.item(boat, "cargo", 3);
  const sheet = new MKBoatSheet(boat);
  const root = { nodeType: 1 };
  sheet._activateCargoContextMenu([root]);
  assert.equal(cargoMenu.root, root);
  assert.equal(cargoMenu.selector, ".mk-boat-cargo-item[data-cargo-item-id]");
  assert.deepEqual(cargoMenu.options, { jQuery: false, fixed: true });
  assert.deepEqual(cargoMenu.entries.map(entry => entry.name), ["MK_SHADOWDARK.storedInventory.edit", "MK_SHADOWDARK.storedInventory.delete"]);
  const row = f.row({ itemId: item.id });
  assert.equal(cargoMenu.entries[0].condition(row), true);
  game.settings.get = () => "light";
  const classes = new Set(["mk-sheet-theme-dark"]);
  const menu = { classList: {
    add: (...values) => values.forEach(value => classes.add(value)),
    remove: (...values) => values.forEach(value => classes.delete(value)),
  } };
  cargoMenu.instance._setPosition(menu);
  assert.deepEqual([...classes], ["mk-stored-inventory-context-menu", "mk-themed-sheet", "mk-sheet-theme-light"]);
  game.settings.get = () => "dark";
  cargoMenu.instance._setPosition(menu);
  assert.ok(classes.has("mk-sheet-theme-dark"));
  assert.equal(classes.has("mk-sheet-theme-light"), false);
  sheet.isEditable = false;
  assert.equal(cargoMenu.entries[0].condition(row), false);
  cargoMenu = null;
  sheet._activateCargoContextMenu(root);
  assert.equal(cargoMenu, null);
  assert.equal(await sheet._onTrashCargoCard(row), false);
  assert.equal(f.prompts.length, 0);
  const observer = new MKBoatSheet(f.actor("observer", BOAT_ACTOR_TYPE, false));
  observer._activateCargoContextMenu(root);
  assert.equal(cargoMenu, null);
});

test("cargo drags unload only one card through the existing native and Dashboard transfer path", async () => {
  const f = fixture();
  const boat = f.actor("boat");
  const cargo = f.item(boat, "supply", 4, 1);
  const hero = f.actor("hero", "Player");
  const writes = new Map();
  const event = { target: { closest: () => ({ dataset: { cargoItemId: cargo.id, itemQuantity: "1", sourceQuantity: "4" } }) }, dataTransfer: { setData: (key, value) => writes.set(key, value) } };
  new MKBoatSheet(boat)._onDragStart(event);
  assert.equal(event.dataTransfer.effectAllowed, "move");
  const data = JSON.parse(writes.get("text/plain"));
  assert.deepEqual(data["mk-shadowdark"], f.payload(boat, cargo)["mk-shadowdark"]);
  const created = await transferVaultItemToActor(hero, data);
  assert.ok(created);
  assert.equal(boat.items.length, 1);
  assert.equal(cargo.system.quantity, 3);
  assert.equal(hero.items[0].system.quantity, 1);
  assert.equal(await transferVaultItemToActor(hero, data), null);
  assert.equal(handleVaultTransferDrop(boat, {}, data), undefined, "Boat sheet must enforce its cargo capacity itself");
});

test("Boat cards retain full quantities and slot costs without changing stored items", async () => {
  const f = fixture();
  const boat = f.actor("boat");
  const swords = f.item(boat, "swords", 3, 2);
  const arrows = f.item(boat, "arrows", 45, 1, "Arrows", {
    system: { slots: { per_slot: 20, slots_used: 1, free_carry: 1 } },
  });
  const cargo = (await new MKBoatSheet(boat).getData()).mk.cargo;
  assert.deepEqual(cargo.items.filter(card => card.id === swords.id).map(card => [card.quantity, card.slots, card.stackable]),
    [[3, 6, undefined]]);
  assert.deepEqual(cargo.items.filter(card => card.id === arrows.id).map(card => [card.quantity, card.stackLimit, card.slots]),
    [[45, undefined, 2]]);
  assert.equal(cargo.used, 8);
  assert.equal(swords.system.quantity, 3);
  assert.equal(arrows.system.quantity, 45);
});

test("rendered Boat cards move complete stacks through the native transfer path", async () => {
  for (const [quantity, perSlot] of [[3, 1], [45, 20]]) {
    const f = fixture();
    const boat = f.actor("boat");
    const item = f.item(boat, "cargo", quantity, 1, "Cargo", { system: { slots: { per_slot: perSlot, slots_used: 1 } } });
    const hero = f.actor("hero", "Player");
    const sheet = new MKBoatSheet(boat);
    const [card] = (await sheet.getData()).mk.cargo.items;
    let payload;
    sheet._onDragStart({ target: { closest: () => ({ dataset: {
      cargoItemId: card.id, itemQuantity: String(card.quantity), sourceQuantity: String(card.quantity),
    } }) }, dataTransfer: { setData: (_type, data) => { payload = JSON.parse(data); } } });
    assert.equal(payload["mk-shadowdark"].cargoTransfer.quantity, quantity);
    assert.ok(await transferVaultItemToActor(hero, payload));
    assert.equal(boat.items.length, 0);
    assert.equal(hero.items[0].system.quantity, quantity);
    assert.equal(await transferVaultItemToActor(hero, payload), null);
    assert.equal(item.system.quantity, quantity);
  }
});

test("Boat Delete removes the full displayed quantity after confirmation", async () => {
  const f = fixture();
  const boat = f.actor("boat");
  const item = f.item(boat, "cargo", 45, 1, "Arrows", { system: { slots: { per_slot: 20, slots_used: 1 } } });
  const sheet = new MKBoatSheet(boat);
  const row = f.row({ itemId: item.id, quantity: 45 });
  assert.equal(await sheet._onTrashCargoCard(row), true);
  assert.equal(boat.items.length, 0);
  assert.equal(f.prompts[0].yes.label, "Delete");
  assert.ok(f.prompts[0].content.includes("× 45"));
  assert.equal(await sheet._onTrashCargoCard(row), false);
});

test("Bastion owners can edit and delete full Vault stacks with stale and ownership checks", async () => {
  const f = fixture();
  const bastion = f.actor("bastion", "mk-shadowdark.bastion");
  bastion.getFlag = (_scope, key) => key === "bastion" ? { upgrades: ["vault"] } : false;
  const item = f.item(bastion, "arrows", 45, 1);
  const sheet = new MKBastionSheet(bastion);
  const [card] = (await sheet.getData()).mk.bastion.vault.items;
  const row = { dataset: { vaultItemId: card.id, itemQuantity: String(card.quantity), sourceQuantity: String(card.quantity) } };
  sheet._activateVaultContextMenu({ nodeType: 1 });
  const [edit, remove] = cargoMenu.entries;
  assert.equal(edit.name, "MK_SHADOWDARK.storedInventory.edit");
  assert.equal(remove.name, "MK_SHADOWDARK.storedInventory.delete");
  edit.callback(row);
  assert.equal(item.sheet.opens, 1);
  bastion.testUserPermission = () => false;
  assert.equal(edit.condition(row), false);
  assert.equal(await sheet._onDeleteVaultItem(row), false);
  bastion.testUserPermission = () => true;
  confirmCargo = () => { item.system.quantity = 44; return true; };
  assert.equal(await sheet._onDeleteVaultItem(row), false);
  assert.equal(bastion.items.length, 1);
  confirmCargo = () => true;
  row.dataset.itemQuantity = row.dataset.sourceQuantity = "44";
  assert.equal(await remove.callback(row), true);
  assert.equal(bastion.items.length, 0);
});

test("Boat transfers move one ordinary card, a full ammunition card, or its final partial card", async () => {
  for (const [quantity, perSlot, count] of [[4, 1, 1], [45, 20, 20], [45, 20, 5], [5, 20, 5]]) {
    const f = fixture();
    const boat = f.actor("boat");
    const item = f.item(boat, "cargo", quantity, 1, "Cargo", { system: { slots: { per_slot: perSlot, slots_used: 1 } } });
    const hero = f.actor("hero", "Player");
    const moved = await transferVaultItemToActor(hero, f.payload(boat, item, count));
    assert.equal(moved.system.quantity, count);
    if (quantity === count) assert.equal(boat.items.length, 0);
    else assert.equal(item.system.quantity, quantity - count);
  }
});

test("missing, stale, oversized or malformed Boat card selections never fall back to a full-stack move", async () => {
  for (const selection of [{}, { quantity: 1 }, { quantity: 1, sourceQuantity: 3 },
    { quantity: 2, sourceQuantity: 4 }, { quantity: 0, sourceQuantity: 4 }, { quantity: 1.5, sourceQuantity: 4 }]) {
    const f = fixture();
    const boat = f.actor("boat");
    const cargo = f.item(boat, "cargo", 4);
    const hero = f.actor("hero", "Player");
    const data = f.payload(boat, cargo);
    delete data["mk-shadowdark"].cargoTransfer.quantity;
    delete data["mk-shadowdark"].cargoTransfer.sourceQuantity;
    Object.assign(data["mk-shadowdark"].cargoTransfer, selection);
    assert.equal(await transferVaultItemToActor(hero, data), null);
    assert.equal(handleVaultTransferDrop(hero, {}, data), false, "Cancel native copying even for an invalid selection");
    await queueStoredInventoryMutation(() => {});
    assert.equal(hero.items.length, 0);
    assert.equal(cargo.system.quantity, 4);
  }
});

test("stale Boat cards cannot start a drag", () => {
  const f = fixture();
  const boat = f.actor("boat");
  const item = f.item(boat, "cargo", 3);
  let prevented = false;
  const event = {
    target: { closest: () => ({ dataset: { cargoItemId: item.id, itemQuantity: "1", sourceQuantity: "4" } }) },
    preventDefault() { prevented = true; },
    dataTransfer: { setData() { assert.fail("Stale cards must not produce a draggable item UUID"); } },
  };
  new MKBoatSheet(boat)._onDragStart(event);
  assert.equal(prevented, true);
});

test("Boat-to-Boat and owned Group-to-Boat drops honor the selected amount and destination capacity", async () => {
  for (const sourceType of [BOAT_ACTOR_TYPE, "Player"]) {
    const f = fixture();
    const source = f.actor("source", sourceType);
    const arrows = f.item(source, "arrows", 45, 1, "Arrows", { system: { slots: { per_slot: 20, slots_used: 1 } } });
    const target = f.actor("target");
    target.system.cargoCapacity = 1;
    const payload = sourceType === BOAT_ACTOR_TYPE ? f.payload(source, arrows, 20) : {
      type: "Item", uuid: arrows.uuid, "mk-shadowdark": { groupInventoryTransfer: {
        sourceActorUuid: source.uuid, sourceItemId: arrows.id, quantity: 20, sourceQuantity: 45,
      } },
    };
    assert.ok(await new MKBoatSheet(target)._onDrop(f.event({ data: payload })));
    assert.equal(arrows.system.quantity, 25);
    assert.equal(target.items[0].system.quantity, 20);
    const full = f.actor("full");
    full.system.cargoCapacity = 0;
    assert.equal(await new MKBoatSheet(full)._onDrop(f.event({ data: f.payload(source, arrows, 5) })), false);
    assert.equal(arrows.system.quantity, 25);
    assert.equal(full.items.length, 0);
  }
});

test("Boat card drops into Group Inventory and the Bastion Vault move only the selected contents", async () => {
  for (const kind of ["group", "bastion"]) {
    const f = fixture();
    game.user.isGM = true;
    const boat = f.actor("boat");
    const item = f.item(boat, "arrows", 45, 1, "Arrows", { system: { slots: { per_slot: 20, slots_used: 1 } } });
    const target = f.actor(kind, kind === "group" ? "Player" : "mk-shadowdark.bastion");
    target.getFlag = (_scope, key) => key === "bastion" ? { upgrades: ["vault"] } : key === "isGroup";
    const event = { ...f.event(), stopPropagation() {}, target: { closest: () => null } };
    const data = f.payload(boat, item, 20);
    if (kind === "group") {
      event.data = data;
      await new MKGroupSheet(target)._onDrop(event);
    } else await new MKBastionSheet(target)._onVaultDrop(event, data, { classList: { remove() {} } });
    assert.equal(target.items.length, 1);
    assert.equal(target.items[0].system.quantity, 20);
    assert.equal(item.system.quantity, 25);
  }
});

test("simultaneous drops of one Boat card consume it only once", async () => {
  const f = fixture();
  const boat = f.actor("boat");
  const item = f.item(boat, "arrows", 45, 1, "Arrows", { system: { slots: { per_slot: 20, slots_used: 1 } } });
  const data = f.payload(boat, item, 20);
  const targets = [f.actor("one", "Player"), f.actor("two", "Player")];
  await Promise.all(targets.map(target => transferVaultItemToActor(target, data)));
  assert.equal(targets.reduce((sum, target) => sum + target.items.length, 0), 1);
  assert.equal(item.system.quantity, 25);
});

test("failed or cancelled partial source updates roll back both unloading and Boat-to-Boat loading", async () => {
  for (const cancel of [false, true]) for (const destination of ["Player", BOAT_ACTOR_TYPE]) {
    const f = fixture();
    const boat = f.actor("boat");
    const item = f.item(boat, "cargo", 4);
    item.update = async () => { if (!cancel) throw new Error("update failed"); };
    const target = f.actor("target", destination);
    const move = destination === "Player" ? transferVaultItemToActor(target, f.payload(boat, item))
      : storeBoatCargo(target, item, { quantity: 1, sourceQuantity: 4 });
    await assert.rejects(move, /update failed|not updated/);
    assert.equal(item.system.quantity, 4);
    assert.equal(target.items.length, 0);
  }
});

test("post-update failures keep a completed card move but source changes during creation roll it back", async () => {
  const f = fixture();
  const boat = f.actor("boat");
  const item = f.item(boat, "cargo", 4);
  const target = f.actor("hero", "Player");
  const update = item.update.bind(item);
  item.update = async changes => { await update(changes); throw new Error("post-update hook failed"); };
  assert.ok(await transferVaultItemToActor(target, f.payload(boat, item)));
  assert.equal(item.system.quantity, 3);
  assert.equal(target.items[0].system.quantity, 1);
  const other = f.actor("other", "Player");
  const create = other.createEmbeddedDocuments.bind(other);
  other.createEmbeddedDocuments = async (...args) => {
    const created = await create(...args);
    item.system.quantity = 2;
    return created;
  };
  await assert.rejects(transferVaultItemToActor(other, f.payload(boat, item)), /inventory changed/);
  assert.equal(other.items.length, 0);
  assert.equal(item.system.quantity, 2);
});

test("Boat templates have localized controls and runtime files are covered by release directories", () => {
  const template = readFileSync(new URL("../templates/boat-sheet.hbs", import.meta.url), "utf8");
  for (const [, key] of template.matchAll(/localize ["']([^"']+)["']/g)) assert.ok(translations[key] || key === "SHADOWDARK.sheet.item.tab.effects", key);
  for (const tab of ["overview", "crew", "cargo", "tab-notes", "tab-effects"]) assert.ok(template.includes(`data-tab="${tab}"`));
  assert.ok(template.includes("{{> actors/_partials/effects-tab}}"));
  assert.doesNotMatch(template, /name="system.passengerCapacity"/);
  assert.doesNotMatch(template, /data-tab="vessel"/);
  const sidebarTop = template.split('<aside class="mk-boat-sidebar">')[1].split('<div class="mk-boat-capacity-grid"')[0];
  for (const field of ["vesselType", "speed", "cost"]) assert.ok(sidebarTop.includes(`name="system.${field}"`));
  assert.doesNotMatch(template, /repairCostPerHp/);
  const namedInputs = [...template.matchAll(/<input\b[^>]*\bname="([^"]+)"/g)].map(match => match[1]);
  for (const field of ["name", "system.vesselType", "system.speed", "system.attributes.ac.value",
    "system.attributes.hp.value", "system.attributes.hp.max", "system.minimumCrew", "system.cargoCapacity"]) {
    assert.equal(namedInputs.filter(name => name === field).length, 1, `${field} must submit exactly once`);
  }
  assert.ok(template.includes("{{> actors/player/notes notesHTML=mk.notesHTML editable=mk.canEdit}}"));
  assert.doesNotMatch(template, /data-action="add-log-entry"/);
  assert.doesNotMatch(template, /mk-boat-hull-track|SD-header|SD-nav|ui\/sd-box/);
  assert.ok(template.includes("{{mk.theme.className}}"));
  assert.ok(template.includes('data-action="toggle-sheet-theme"'));
  const manifest = JSON.parse(readFileSync(new URL("../module.json", import.meta.url), "utf8"));
  assert.ok(manifest.esmodules.includes("scripts/boat-sheet/boat-sheet.js"));
  assert.ok(manifest.styles.includes("styles/boat-sheet.css"));
});

test("Command Deck edits save every stored stat and notes without changing crew or cargo", async () => {
  const f = fixture();
  const boat = f.actor("boat");
  const captain = f.actor("captain", "Player");
  boat.system.crew = [{ actorUuid: captain.uuid, name: captain.name, role: "Captain" }];
  f.item(boat, "supplies", 2);
  const crewBefore = structuredClone(boat.system.crew);
  const itemsBefore = boat.items.map(item => item.toObject());
  const fields = {
    name: "Sea Wren", "system.vesselType": "Sloop", "system.speed": "Near (sailing)",
    "system.attributes.ac.value": "14", "system.attributes.hp.value": "28", "system.attributes.hp.max": "40",
    "system.crewCapacity": "10", "system.cargoCapacity": "24", "system.passengerCapacity": "6",
    "system.notes": "<p>Ship's log</p>",
  };
  const sheet = new MKBoatSheet(boat);
  await sheet._updateObject({}, fields);
  assert.equal(boat.name, "Sea Wren");
  assert.equal(boat.system.vesselType, "Sloop");
  assert.equal(boat.system.speed, "Near (sailing)");
  assert.deepEqual(boat.system.attributes, { ac: { value: 14 }, hp: { value: 28, max: 40 } });
  assert.equal(boat.system.crewCapacity, 10);
  assert.equal(boat.system.cargoCapacity, 24);
  assert.equal(boat.system.passengerCapacity, undefined);
  assert.equal(boat.system.notes, "<p>Ship's log</p>");
  assert.deepEqual(boat.system.crew, crewBefore);
  assert.deepEqual(boat.items.map(item => item.toObject()), itemsBefore);
  const data = await sheet.getData();
  assert.equal(data.mk.crew[0].role, "captain");
  assert.equal(data.mk.cargo.used, 2);
});

test("read-only Command Deck views keep available overview crew and cargo links openable", () => {
  const f = fixture();
  const sheet = new MKBoatSheet(f.actor("boat", BOAT_ACTOR_TYPE, false));
  const openCrew = { dataset: { action: "open-crew" }, closest: () => null };
  const missingCrew = { dataset: { action: "open-crew" }, closest: () => ({}) };
  const openCargo = { dataset: { action: "open-cargo" } };
  const cargoHelp = { dataset: { action: "cargo-help" } };
  const themeToggle = { dataset: { action: "toggle-sheet-theme" } };
  const stat = { disabled: false };
  sheet._disableFields({
    controls: [openCrew, missingCrew, openCargo, cargoHelp, themeToggle, stat],
    querySelectorAll: () => [openCrew, missingCrew, openCargo, cargoHelp, themeToggle],
  });
  assert.equal(openCrew.disabled, false);
  assert.equal(openCargo.disabled, false);
  assert.equal(cargoHelp.disabled, false);
  assert.equal(themeToggle.disabled, false);
  assert.equal(missingCrew.disabled, true);
  assert.equal(stat.disabled, true);
});

test("Boat appearance uses its client preference on owned and read-only sheets without actor updates", async () => {
  const f = fixture();
  game.settings.get = (_module, key) => key === "boatSheetTheme" ? "light" : "dark";
  for (const owned of [true, false]) {
    const boat = f.actor(`boat-${owned}`, BOAT_ACTOR_TYPE, owned);
    const data = await new MKBoatSheet(boat).getData();
    assert.equal(data.mk.theme.value, "light");
    assert.equal(data.mk.canEdit, owned);
    assert.equal(boat.updates.length, 0);
  }
});

test("cargo instructions follow the Boat theme without changing the read-only Boat", async t => {
  const previousApi = foundry.applications.api;
  t.after(() => { foundry.applications.api = previousApi; });
  foundry.applications.api = { DialogV2: class {
    constructor(options) { this.options = options; }
    render(force) { assert.equal(force, true); return this; }
  } };
  const f = fixture();
  const boat = f.actor("boat", BOAT_ACTOR_TYPE, false);
  const sheet = new MKBoatSheet(boat);
  for (const theme of ["dark", "light"]) {
    game.settings.get = () => theme;
    const dialog = await sheet._onCargoHelp(f.event());
    assert.equal(dialog.options.window.title, translations["MK_SHADOWDARK.boat.cargoHelpTitle"]);
    assert.ok(dialog.options.content.includes(translations["MK_SHADOWDARK.boat.cargoHint"]));
    assert.deepEqual(dialog.options.classes, ["mk-boat-dialog", "mk-themed-sheet", `mk-sheet-theme-${theme}`]);
    assert.deepEqual(dialog.options.buttons, [{ action: "close", label: "Close", default: true }]);
  }
  assert.equal(boat.updates.length, 0);
  assert.equal(boat.items.length, 0);
  delete foundry.applications.api;
  assert.equal(await sheet._onCargoHelp(f.event()), null);
});

test("simultaneous local cargo drops transfer a source stack only once", async () => {
  const f = fixture();
  const source = f.actor("hero", "Player");
  const item = f.item(source);
  const boats = [f.actor("first"), f.actor("second")];
  await Promise.all(boats.map(boat => storeBoatCargo(boat, item)));
  assert.equal(boats.reduce((sum, boat) => sum + boat.items.length, 0), 1);
  const sourceBoat = boats.find(boat => boat.items.length);
  const cargo = sourceBoat.items[0];
  const targets = [f.actor("one", "Player"), f.actor("two", "Player")];
  await Promise.all(targets.map(target => transferVaultItemToActor(target, f.payload(sourceBoat, cargo))));
  assert.equal(targets.reduce((sum, target) => sum + target.items.length, 0), 1);
});

test("cancelled source deletion rolls back cargo while post-delete hook errors preserve a completed move", async () => {
  const f = fixture();
  const source = f.actor("hero", "Player");
  const item = f.item(source);
  const boat = f.actor("boat");
  const remove = source.deleteEmbeddedDocuments.bind(source);
  source.deleteEmbeddedDocuments = async () => [];
  await assert.rejects(storeBoatCargo(boat, item), /source Item could not be removed/);
  assert.equal(source.items.length, 1);
  assert.equal(boat.items.length, 0);
  source.deleteEmbeddedDocuments = async (...args) => { await remove(...args); throw new Error("hook failed"); };
  assert.ok(await storeBoatCargo(boat, item));
  assert.equal(source.items.length, 0);
  assert.equal(boat.items.length, 1);
});
