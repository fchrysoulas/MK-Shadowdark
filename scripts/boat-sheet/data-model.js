import { BOAT_ACTOR_TYPE, isBoatAbility } from "./constants.js";
import { boatSpeed, getBoatCrew } from "./crew.js";
import { getBoatOperation, getBoatPassengerCapacity } from "../libs/boat-rules.js";

class BoatDataModel extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    const fields = foundry.data.fields;
    const count = () => new fields.NumberField({ required: true, nullable: false, integer: true, initial: 0, min: 0 });
    const roster = (crew = false) => new fields.ArrayField(new fields.SchemaField({
      ...(crew ? { quantity: new fields.NumberField({ required: true, nullable: false, integer: true, initial: 1, min: 1 }) } : {}),
      actorUuid: new fields.StringField({ required: true, blank: false }),
      name: new fields.StringField({ initial: "" }), role: new fields.StringField({ initial: "" }),
    }));
    return {
      attributes: new fields.SchemaField({
        ac: new fields.SchemaField({ value: new fields.NumberField({ integer: true, initial: 10, min: 0 }) }),
        hp: new fields.SchemaField({ value: count(), max: count() }),
      }),
      vesselType: new fields.StringField({ initial: "" }),
      speed: new fields.StringField({ initial: "" }),
      cost: new fields.NumberField({ required: true, nullable: false, initial: 0, min: 0 }),
      crewCapacity: count(), cargoCapacity: count(),
      minimumCrew: new fields.NumberField({ required: true, nullable: false, integer: true, initial: 4, min: 0 }),
      crew: roster(true), passengers: roster(),
      notes: new fields.HTMLField(),
    };
  }

  get passengerCapacity() { return getBoatPassengerCapacity({ system: this }); }

  get effectiveSpeed() {
    return boatSpeed(this.speed, getBoatOperation(this.parent, getBoatCrew(this.parent)).shortCrew);
  }

  // Reuse Shadowdark's NPC attack pipeline without making boats NPCs or replacing system APIs.
  get rollConfigGenerators() {
    const npc = globalThis.CONFIG?.Actor?.dataModels?.NPC?.prototype;
    return { attack: npc?._generateAttackConfig?.bind(this) };
  }

  async rollAttack(itemId, config = {}) {
    const item = this.parent?.items?.get?.(itemId);
    if (!isBoatAbility(item) || ["NPC Feature", "Property"].includes(item.type)) return false;
    const npc = globalThis.CONFIG?.Actor?.dataModels?.NPC?.prototype;
    return npc?.rollAttack?.call(this, itemId, config);
  }
}

function registerBoatDataModel() {
  const models = globalThis.CONFIG?.Actor?.dataModels;
  if (!models) return false;
  models[BOAT_ACTOR_TYPE] = BoatDataModel;
  return true;
}

export { BoatDataModel, registerBoatDataModel };
