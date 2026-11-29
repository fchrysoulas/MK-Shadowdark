import { boatLabel } from "./constants.js";
import { CAMPING_MEMBER_DRAG_TYPE } from "../group-sheet/constants.js";

function draggedPartyMember(event) {
  const transfer = (event.originalEvent ?? event).dataTransfer;
  const uuid = transfer?.getData?.(CAMPING_MEMBER_DRAG_TYPE) || transfer?.getData?.("text/plain");
  return /^(?:Actor|Scene|Compendium)\.\S+$/.test(uuid ?? "") ? { type: "Actor", uuid } : null;
}

function getBoatCrew(actor, roster = "crew") {
  const seen = new Set();
  return Array.from(actor?.system?.[roster] ?? []).flatMap(entry => {
    const actorUuid = String(entry?.actorUuid ?? "").trim();
    if (!actorUuid || actorUuid === actor?.uuid || seen.has(actorUuid)) return [];
    seen.add(actorUuid);
    const quantity = Number(entry.quantity);
    const extra = roster === "crew" && Number.isSafeInteger(quantity) && quantity > 1 ? { quantity } : {};
    return [{ ...extra, actorUuid, name: String(entry.name ?? ""), role: String(entry.role ?? "") }];
  });
}

async function resolveAboardActor(uuid) {
  if (!uuid || typeof globalThis.fromUuid !== "function") return null;
  try {
    const document = await globalThis.fromUuid(uuid);
    const actor = document?.documentName === "Token" ? document.actor : document;
    return actor?.documentName === "Actor" && ["Player", "NPC"].includes(actor.type)
      && actor.visible !== false ? actor : null;
  } catch (_error) {
    // Keep unavailable links removable without preventing the rest of the crew from rendering.
    return null;
  }
}

function isParty(actor) {
  return Boolean(actor?.getFlag?.("mk-shadowdark", "isGroup"));
}

async function resolveCrewActor(uuid) {
  const actor = await resolveAboardActor(uuid);
  return isParty(actor) ? null : actor;
}

async function getBoardingPassengers(actor) {
  if (!isParty(actor)) return [actor];
  const party = actor.getFlag("mk-shadowdark", "group");
  const members = party?.activeMembers ?? party?.members;
  if (!Array.isArray(members)) return [];
  const people = await Promise.all([...new Set(members)].map(resolveCrewActor));
  return people.every(Boolean) ? people : [];
}

function countCrew(entries) {
  return entries.reduce((total, entry) => total + (entry.quantity ?? 1), 0);
}

function crewMinimum(capacity) {
  return Math.ceil(Math.max(0, Number(capacity) || 0) / 2);
}

function boatSpeed(speed, shortCrew) {
  const base = String(speed ?? "").trim();
  if (!shortCrew || !base) return base;
  // Only halve an unambiguous leading speed. Preserve narrative speeds and compound rates.
  const simple = /^(\d+(?:\.\d+)?)([^\d]*)$/u.exec(base);
  return simple ? `${Number(simple[1]) / 2}${simple[2]}` : boatLabel("halfOfSpeed", { speed: base });
}

async function buildBoatCrewData(actor, roster = "crew") {
  return Promise.all(getBoatCrew(actor, roster).map(async entry => {
    const linked = await resolveCrewActor(entry.actorUuid);
    return { ...entry, crewQuantity: entry.quantity ?? 1, isNpc: linked?.type === "NPC", name: linked?.name ?? entry.name, img: linked?.img ?? "icons/svg/mystery-man.svg", available: Boolean(linked) };
  }));
}

export { getBoatCrew, resolveAboardActor, resolveCrewActor, buildBoatCrewData, getBoardingPassengers, draggedPartyMember, isParty, countCrew, crewMinimum, boatSpeed };
