import test from "node:test";
import assert from "node:assert/strict";
import { boatRoleChoices, getBoatOperation, getBoatPassengerCapacity, getBoatPassengerCount, hasCrewProperty, normalizeBoatRole } from "../scripts/libs/boat-rules.js";
import { preventUndercrewedMovement } from "../scripts/boat-sheet/movement.js";

function vessel(minimumCrew = 4) {
  return { type: "mk-shadowdark.boat", system: { minimumCrew, crew: [], attributes: { hp: { value: 3, max: 30 } } }, items: [] };
}

test("Crew or Crew (C) enables per-boat requirements; other properties and ordinary cargo do not", () => {
  const boat = vessel(6);
  assert.equal(getBoatOperation(boat, []).canMove, true);
  for (const [type, name, expected] of [["Property", "Crew", true], ["Property", "Crew (C)", true],
    ["NPC Feature", "Crew (C)", true], ["Basic", "Crew (C)", false], ["Property", "Crew quarters", false]]) {
    boat.items = [{ type, name }];
    assert.equal(hasCrewProperty(boat), expected);
    assert.equal(getBoatOperation(boat, [{ quantity: 5 }]).canMove, !expected);
    assert.equal(getBoatOperation(boat, [{ quantity: 6 }]).canMove, true);
  }
  boat.items = [{ type: "Property", name: "Crew" }];
  boat.system.minimumCrew = 0;
  assert.equal(getBoatOperation(boat, []).canMove, true);
});

test("passenger capacity follows maximum HP and excludes current damage and carried gear", () => {
  const boat = vessel();
  assert.equal(getBoatPassengerCapacity(boat), 30);
  boat.system.attributes.hp.value = 0;
  boat.system.passengers = [{ actorUuid: "Actor.hero" }];
  assert.equal(getBoatPassengerCapacity(boat), 30);
  boat.system.attributes.hp.max = 12;
  assert.equal(getBoatPassengerCapacity(boat), 12);
  assert.equal(getBoatPassengerCount({ passengers: [{}, {}], warbands: [{ quantity: 2 }], crew: [{ quantity: 100 }] }), 42);
});

test("roles preserve custom labels and do not change whether Crew staffing is sufficient", () => {
  assert.equal(normalizeBoatRole("Pilot"), "helmsman");
  assert.equal(normalizeBoatRole("Warrior"), "marine");
  assert.equal(normalizeBoatRole("Cook"), "Cook");
  assert.equal(normalizeBoatRole("", "passengers"), "passenger");
  assert.equal(boatRoleChoices("Cook").find(role => role.selected).label, "Cook");
  const boat = vessel();
  boat.items = [{ type: "Property", name: "Crew (C)" }];
  assert.equal(getBoatOperation(boat, [{ role: "sailor", quantity: 4 }]).canMove, true);
  assert.equal(getBoatOperation(boat, [{ role: "captain" }, { role: "helmsman" }, { role: "navigator" }]).canMove, false);
  assert.equal(getBoatOperation(boat, [{ quantity: 4, available: false }]).canMove, false);
});

test("older Group NPC vessels use trained Crew assignments rather than warbands for movement", t => {
  const oldGame = globalThis.game;
  t.after(() => { globalThis.game = oldGame; });
  const boat = { uuid: "Actor.ship", type: "NPC", items: [{ type: "NPC Feature", name: "Crew (C)" }],
    flags: { "mk-shadowdark": { boat: { minimumCrew: 5 } } } };
  const assignment = { actorUuid: boat.uuid, crew: [{ actorUuid: "Actor.sailor", quantity: 4 }], warbands: [{ actorUuid: "Actor.marines", quantity: 100 }] };
  globalThis.game = { actors: new Map([["party", { getFlag: (_scope, key) => key === "isGroup" ? true : { boats: [boat.uuid], boatAssignments: [assignment] } }]]) };
  const token = { actor: boat, x: 0, y: 0 };
  assert.equal(preventUndercrewedMovement(token, { y: 100 }), false);
  assignment.crew[0].quantity = 5;
  assert.equal(preventUndercrewedMovement(token, { y: 100 }), undefined);
  assignment.crew = [];
  boat.items = [];
  assert.equal(preventUndercrewedMovement(token, { y: 100 }), undefined);
});
