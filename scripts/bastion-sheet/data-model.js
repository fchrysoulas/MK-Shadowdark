import { BASTION_ACTOR_TYPE } from "./constants.js";

const defineBastionDataModel = TypeDataModel => class BastionDataModel extends TypeDataModel {
  static defineSchema() {
    const fields = foundry.data.fields;

    return {
      attributes: new fields.SchemaField({
        ac: new fields.SchemaField({
          value: new fields.NumberField({ integer: true, initial: 10, min: 0 }),
        }),
        hp: new fields.SchemaField({
          value: new fields.NumberField({ integer: true, initial: 0, min: 0 }),
          max: new fields.NumberField({ integer: true, initial: 0, min: 0 }),
        }),
      }),
      coins: new fields.SchemaField({
        gp: new fields.NumberField({ integer: true, initial: 0, min: 0 }),
        sp: new fields.NumberField({ integer: true, initial: 0, min: 0 }),
        cp: new fields.NumberField({ integer: true, initial: 0, min: 0 }),
      }),
      location: new fields.StringField({ initial: "" }),
      notes: new fields.HTMLField(),
    };
  }
};

let BastionDataModel;
function getBastionDataModel() {
  const base = globalThis.foundry?.abstract?.TypeDataModel;
  if (typeof base === "function") BastionDataModel ??= defineBastionDataModel(base);
  return BastionDataModel;
}
getBastionDataModel();

function registerBastionDataModel() {
  const dataModels = globalThis.CONFIG?.Actor?.dataModels;
  if (!dataModels || !getBastionDataModel()) return false;

  dataModels[BASTION_ACTOR_TYPE] = BastionDataModel;
  return true;
}

export { BastionDataModel, registerBastionDataModel };
