import { getModuleFlag } from "./actors.js";
import { getBoatCrewSlots } from "./activities.js";
import { BASTION_ACTOR_TYPE } from "../bastion-sheet/constants.js";
import { BOAT_ACTOR_TYPE, BOAT_PASSENGER_CAPACITY, boatLabel } from "../boat-sheet/constants.js";
import { getBoatCrew, countCrew, crewMinimum, boatSpeed } from "../boat-sheet/crew.js";
import { buildGearInventoryData } from "../libs/inventory-slots.js";

const GROUP_ACTOR_LINKS = Object.freeze({
  warbands: { type: "NPC", label: "warband", dropLabel: "an NPC actor representing a warband" },
  boats: { type: ["NPC", BOAT_ACTOR_TYPE], label: "boat", dropLabel: "a Boat actor or an NPC actor representing a boat" },
  bastions: { type: BASTION_ACTOR_TYPE, label: "Bastion", dropLabel: "a Bastion actor" },
});
const BOAT_ASSIGNMENT_KINDS = ["crew", "warbands", "passengers"];
export async function buildWarbandDisplay(sheet, warbands, groupData, boats, bastions) {
    const assignments = new Map(warbands.map(warband => [warband.uuid, []]));
    const addAssignment = (uuid, kind, location, quantity, hasGranary = false) => {
      const destinations = assignments.get(uuid);
      if (!destinations) return;
      const amount = Number(quantity);
      const count = Number.isFinite(amount) ? Math.max(1, Math.floor(amount)) : 1;
      const existing = destinations.find(entry => entry.kind === kind && entry.uuid === location.uuid);
      if (existing) existing.quantity += count;
      else destinations.push({ kind, uuid: location.uuid, name: location.name, quantity: count, hasGranary });
    };

    for (const boat of boats) {
      const assignment = groupData.boatAssignments.find(entry => entry.actorUuid === boat.uuid);
      for (const warband of assignment?.warbands ?? []) {
        addAssignment(warband.actorUuid, "boat", boat, warband.quantity);
      }
    }

    let hasUnavailableBastions = false;
    for (const bastion of bastions) {
      const actor = bastion.available ? await sheet._resolveLinkedActor(bastion.uuid, BASTION_ACTOR_TYPE) : null;
      if (!actor) {
        hasUnavailableBastions = true;
        continue;
      }
      // Bastion defenses own these assignments; the Group Sheet only reads them.
      const state = getModuleFlag(actor, "bastion", {});
      const hasGranary = Array.isArray(state?.upgrades) && state.upgrades.includes("granary");
      const stationed = state?.defenses?.warbands;
      for (const warband of Array.isArray(stationed) ? stationed : []) {
        const uuid = String(warband?.actorUuid ?? warband?.uuid ?? "").trim();
        addAssignment(uuid, "bastion", bastion, warband?.quantity, hasGranary);
      }
    }

    const entries = await Promise.all(warbands.map(async warband => {
      const actor = warband.available ? await sheet._resolveLinkedActor(warband.uuid, "NPC") : null;
      const rawLevel = actor?.system?.level?.value;
      const level = rawLevel === undefined || rawLevel === null || String(rawLevel).trim() === ""
        ? NaN : Number(rawLevel);
      const ac = actor?.system?.attributes?.ac?.value;
      const hp = actor?.system?.attributes?.hp ?? {};
      const value = Number(hp.value);
      const max = Number(hp.max ?? hp.value);
      const hasHp = hp.value != null && hp.max != null && Number.isFinite(value) && Number.isFinite(max);
      const deployments = assignments.get(warband.uuid).map(entry => ({
        ...entry,
        icon: entry.kind === "boat" ? "fa-ship" : "fa-chess-rook",
        label: `${entry.kind === "boat" ? "Boat" : "Bastion"}: ${entry.name}${entry.quantity > 1 ? ` × ${entry.quantity}` : ""}`,
      }));
      if (!deployments.length) {
        deployments.push(hasUnavailableBastions
          ? { kind: "unknown", icon: "fa-question-circle", label: "Assignment unavailable" }
          : { kind: "following", icon: "fa-person-walking", label: "Following the group" });
      }
      return {
        ...warband,
        levelLabel: Number.isInteger(level) && level >= 0 ? level : "-",
        acLabel: ac === undefined || ac === null || String(ac).trim() === "" ? "-" : ac,
        hp: {
          known: hasHp,
          value: hasHp ? value : 0,
          max: hasHp ? max : 0,
          percent: hasHp && max > 0 ? Math.min(100, Math.max(0, Math.round(100 * value / max))) : 0,
        },
        deployments,
      };
    }));
    const counts = Object.fromEntries(["following", "boat", "bastion", "unknown"].map(kind => [
      kind, entries.filter(entry => entry.deployments.some(deployment => deployment.kind === kind)).length,
    ]));
    return { entries, hasEntries: entries.length > 0, count: entries.length, counts, hasUnavailableBastions };
  }


export async function buildAssetSummary(sheet, data) {
    const hirelingWeeklySalary = 1;
    const warbands = await Promise.all(data.warbands.entries.map(async warband => {
      const actor = warband.available ? await sheet._resolveLinkedActor(warband.uuid, "NPC") : null;
      const rawLevel = actor?.system?.level?.value;
      const level = rawLevel === undefined || rawLevel === null || String(rawLevel).trim() === ""
        ? NaN
        : Number(rawLevel);
      const hasWages = Number.isInteger(level) && level >= 0
        && !warband.deployments.some(entry => entry.kind === "unknown");
      // Each destination can contain multiple units; only its own Granary discounts those units.
      const weeklyWages = hasWages ? warband.deployments.reduce((total, entry) => (
        total + Math.max(0, 3 * level - (entry.hasGranary ? 3 : 0)) * (entry.quantity ?? 1)
      ), 0) : null;
      return {
        ...warband,
        hasWages,
        level: hasWages ? level : null,
        weeklyWages,
        detail: hasWages ? `Level ${level} · ${weeklyWages} gp/week` : "Wages unavailable",
        assignments: [{ label: "Assignment", text: warband.deployments.map(entry => entry.label).join("; ") }],
      };
    }));
    const hirelingSalaries = data.hirelings.entries.length * hirelingWeeklySalary;
    const warbandWages = warbands.reduce((total, warband) => total + (warband.weeklyWages ?? 0), 0);
    const categories = [
      {
        label: "Hirelings", icon: "fa-user-shield", tab: "hirelings",
        entries: data.hirelings.entries.map(hireling => ({
          ...hireling,
          detail: [
            hireling.background,
            `Owner: ${hireling.ownerOptions.find(owner => owner.selected)?.name ?? "Unassigned"}`,
            `${hireling.carrySlots} carry slots`,
            `${hirelingWeeklySalary} gp/week`,
          ].filter(Boolean).join(" · "),
        })),
      },
      { label: "Warbands", icon: "fa-people-group", tab: "warbands", entries: warbands },
      {
        label: "Mounts", icon: "fa-horse", tab: "mounts",
        entries: data.mounts.entries.map(mount => ({
          ...mount,
          detail: `${mount.hasRider ? `Rider: ${mount.riderName}` : "No active rider"} · ${mount.availableCarrySlots} free slots · HP ${mount.hpValue}/${mount.hpMax}`,
        })),
      },
      {
        label: "Boats", icon: "fa-ship", tab: "boats",
        entries: data.boats.entries.map(boat => ({
          ...boat,
          detail: [
            boat.captainName ? `Captain: ${boat.captainName}` : "",
            boat.available ? `${boat.crewSlotsUsed}/${boat.crewSlotCapacity} crew slots` : "",
          ].filter(Boolean).join(" · "),
          assignments: boat.assignmentSections.filter(section => section.hasEntries).map(section => ({
            label: section.label,
            text: section.entries.map(entry => `${entry.name} × ${entry.quantity}`).join(", "),
          })),
        })),
      },
      { label: "Bastions", icon: "fa-chess-rook", tab: "bastions", entries: data.bastions.entries },
    ];
    return {
      wages: {
        hirelings: hirelingSalaries,
        warbands: warbandWages,
        total: hirelingSalaries + warbandWages,
        incomplete: warbands.some(warband => !warband.hasWages)
          || (data.warbands.hasUnavailableBastions && warbands.length > 0),
      },
      categories: categories.map(category => ({ ...category, count: category.entries.length })),
    };
  }


export async function buildGroupActorLinks(sheet, groupData, kind) {
    const definition = GROUP_ACTOR_LINKS[kind];
    const entries = [];
    for (const uuid of groupData[kind]) {
      const card = await sheet._buildLinkedActorCard(uuid, definition.type, definition.label);
      if (kind === "boats") {
        card.passengerCapacity = BOAT_PASSENGER_CAPACITY;
        const linkedBoat = card.available ? await sheet._resolveLinkedActor(uuid, definition.type) : null;
        if (linkedBoat?.type === BOAT_ACTOR_TYPE) {
          const crew = getBoatCrew(linkedBoat);
          card.isBoatActor = true;
          card.vesselType = String(linkedBoat.system?.vesselType ?? "").trim();
          card.captainName = "";
          card.crewSlotsUsed = countCrew(crew);
          card.crewSlotCapacity = Number(linkedBoat.system?.crewCapacity ?? 0);
          card.passengerCount = getBoatCrew(linkedBoat, "passengers").length;
          card.minimumCrew = crewMinimum(card.crewSlotCapacity);
          card.shortCrew = card.crewSlotsUsed < card.minimumCrew;
          card.effectiveSpeed = boatSpeed(linkedBoat.system?.speed, card.shortCrew);
          card.hull = linkedBoat.system?.attributes?.hp ?? {};
          card.ac = linkedBoat.system?.attributes?.ac?.value ?? 0;
          card.cargo = buildGearInventoryData(linkedBoat.items, linkedBoat.system?.cargoCapacity);
          card.assignmentSections = [{ kind: "crew", label: "Crew", hasEntries: crew.length > 0,
            entries: await Promise.all(crew.map(async entry => ({
              ...await sheet._buildLinkedActorCard(entry.actorUuid, ["Player", "NPC"], "crew member"), quantity: entry.quantity ?? 1,
            }))),
          }];
          entries.push(card);
          continue;
        }
        const assignment = groupData.boatAssignments.find(entry => entry.actorUuid === uuid);
        card.captainName = assignment.captainName;
        card.assignmentSections = [];
        for (const assignmentKind of BOAT_ASSIGNMENT_KINDS) {
          const passenger = assignmentKind === "passengers";
          const assigned = [];
          for (const entry of assignment[assignmentKind]) {
            assigned.push({
              ...await sheet._buildLinkedActorCard(entry.actorUuid, passenger ? ["Player", "NPC"] : "NPC", passenger ? "passenger" : assignmentKind === "crew" ? "crew member" : "warband"),
              quantity: entry.quantity,
            });
          }
          card.assignmentSections.push({
            kind: assignmentKind,
            passenger, label: passenger ? boatLabel("passengerLabel") : assignmentKind === "crew" ? "Crew" : "Warbands",
            slotRule: passenger ? `${assigned.length}/${BOAT_PASSENGER_CAPACITY}` : assignmentKind === "crew" ? "1 crew slot each" : "20 crew slots each",
            entries: assigned,
            hasEntries: assigned.length > 0,
          });
        }
        const boat = card.available ? await sheet._resolveLinkedActor(uuid, "NPC") : null;
        card.crewSlotsUsed = getBoatCrewSlots(assignment);
        card.crewSlotCapacity = sheet._getBoatCrewCapacity(boat);
        card.minimumCrew = crewMinimum(card.crewSlotCapacity);
        card.shortCrew = card.available && card.crewSlotsUsed < card.minimumCrew;
        card.effectiveSpeed = boatSpeed(boat?.system?.move, card.shortCrew);
        card.crewSlotsRemaining = Math.max(0, card.crewSlotCapacity - card.crewSlotsUsed);
        card.crewSlotsOver = Math.max(0, card.crewSlotsUsed - card.crewSlotCapacity);
        card.overCapacity = card.available && card.crewSlotsOver > 0;
      }
      entries.push(card);
    }
    return entries;
  }


export { GROUP_ACTOR_LINKS, BOAT_ASSIGNMENT_KINDS };
