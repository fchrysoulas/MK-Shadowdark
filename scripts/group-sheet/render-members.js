import { resolveActorFromUuid } from "./actors.js";
import { buildMemberData } from "./inventory.js";

// This cache belongs to one render only: later renders must see fresh documents.
export async function buildRenderMembers(uuids, { resolveActor = resolveActorFromUuid, buildMember = buildMemberData } = {}) {
  const pending = new Map();
  const unique = [...new Set(uuids)];
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(4, unique.length) }, async () => {
    while (next < unique.length) {
      const uuid = unique[next++];
      const actor = await resolveActor(uuid);
      pending.set(uuid, actor ? { actor, member: await buildMember(actor) } : null);
    }
  }));
  const entries = uuids.map(uuid => pending.get(uuid)).filter(Boolean);
  return { actors: entries.map(entry => entry.actor), members: entries.map(entry => entry.member) };
}
