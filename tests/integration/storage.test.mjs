import test from "node:test";
import assert from "node:assert/strict";
import { installStoredInventoryTransport } from "../helpers/stored-inventory-transport.mjs";
import { core, sheet, tools, documentWithFlags, world } from "./foundry.mjs";

async function setup(kind) {
  const f = await world([tools, sheet, core]);
  await f.start();
  game.user = f.player;
  const transport = installStoredInventoryTransport();
  const docs = new Map();
  globalThis.fromUuid = async uuid => docs.get(uuid);
  let sequence = 0;
  function addItem(parent, data) {
    const id = "item" + ++sequence;
    const item = { ...structuredClone(data), id, uuid: parent.uuid + ".Item." + id, parent,
      toObject() { return { type: this.type, system: structuredClone(this.system), flags: structuredClone(this.flags) }; },
      async update(changes) {
        assert.equal(game.user, transport.gm);
        this.system.quantity = changes["system.quantity"];
      },
    };
    parent.items.set(id, item);
    docs.set(item.uuid, item);
    return item;
  }
  function actor(id, type, flags) {
    const items = new Map();
    items[Symbol.iterator] = items.values;
    const doc = { ...documentWithFlags(flags), id, uuid: "Actor." + id, type, documentName: "Actor",
      items, isOwner: true,
      testUserPermission(user, permission) {
        return user.id === f.player.id && (this.isOwner || (this.observer && permission === "OBSERVER"));
      },
      async createEmbeddedDocuments(name, entries) {
        assert.equal(name, "Item");
        assert.equal(game.user, transport.gm);
        return entries.map(data => addItem(this, data));
      },
      async deleteEmbeddedDocuments(name, ids) {
        assert.equal(name, "Item");
        assert.equal(game.user, transport.gm);
        for (const id of ids) {
          docs.delete(items.get(id).uuid);
          items.delete(id);
        }
      },
    };
    docs.set(doc.uuid, doc);
    return doc;
  }
  const types = { groupInventoryTransfer: "Player", cargoTransfer: core + ".boat", vaultTransfer: core + ".bastion" };
  const group = kind === "groupInventoryTransfer";
  const source = actor("store", types[kind], { [core]: { isGroup: group, bastion: { upgrades: ["vault"] } } });
  source.observer = group;
  source.isOwner = !group;
  const target = actor("hero", "Player", {});
  const item = addItem(source, { type: "Basic", system: { quantity: 3 }, flags: { [core]: { custom: true } } });
  const transfer = { sourceActorUuid: source.uuid, sourceItemId: item.id };
  if (kind === "cargoTransfer") Object.assign(transfer, { quantity: 1, sourceQuantity: 3 });
  const payload = { type: "Item", uuid: item.uuid, [core]: { [kind]: transfer } };
  const slot = { dataset: { quickSlot: "quick1" }, matches: selector => selector.includes("quickslot") };
  const app = f.dashboard(target);
  const drop = () => app._onDrop({
    preventDefault() {}, stopPropagation() {}, target: { closest: () => slot },
    dataTransfer: { getData: () => JSON.stringify(payload) },
  });
  return { ...f, source, target, item, drop };
}

for (const kind of ["groupInventoryTransfer", "cargoTransfer", "vaultTransfer"]) {
  test(kind + " grants one player drop, preserves quantities and assigns the received item", async () => {
    const f = await setup(kind);
    await Promise.all([f.drop(), f.drop()]);
    assert.equal(f.target.items.size, 1);
    const [received] = f.target.items.values();
    assert.deepEqual(received.flags, f.item.flags);
    assert.notEqual(received.id, f.item.id);
    assert.equal(received.system.quantity, kind === "cargoTransfer" ? 1 : 3);
    const remaining = f.source.items.get(f.item.id)?.system.quantity ?? 0;
    assert.equal(remaining + received.system.quantity, 3);
    assert.deepEqual(f.target.flags[sheet].quickSlots, [received.id, null, null]);
    assert.equal(f.target.writes.length, 1);
  });

  test(kind + " declines missing authority and unavailable services without changing either inventory", async () => {
    const f = await setup(kind);
    f.source.isOwner = false;
    f.source.observer = false;
    await f.drop();
    assert.equal(f.target.items.size, 0);
    f.source.isOwner = true;
    f.target.isOwner = false;
    await f.drop();
    assert.equal(f.target.items.size, 0);
    f.target.isOwner = true;
    f.modules.get(core).active = false;
    await f.drop();
    assert.ok(f.notifications.some(message => message.includes("contract 1")));
    assert.equal(f.source.items.size, 1);
    assert.equal(f.item.system.quantity, 3);
    assert.equal(f.target.items.size, 0);
    assert.deepEqual(f.target.writes, []);
  });
}
