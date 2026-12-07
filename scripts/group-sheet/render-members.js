import { resolveActorFromUuid } from "./actors.js";
import { buildMemberData, getActorClassName } from "./inventory.js";

// Share pending UUID lookups across one sheet render, including linked assets.
function memoizeForRender(load) {
  const pending = new Map();
  return key => {
    if (!pending.has(key)) pending.set(key, load(key));
    return pending.get(key);
  };
}

export function createRenderActorLookup() {
  const getClassName = memoizeForRender(getActorClassName);
  return {
    resolveActor: memoizeForRender(resolveActorFromUuid),
    getClassName,
    buildMember: actor => buildMemberData(actor, getClassName),
  };
}

export async function mapRenderEntries(values, build) {
  const results = new Array(values.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(4, values.length) }, async () => {
    while (next < values.length) {
      const index = next++;
      results[index] = await build(values[index]);
    }
  }));
  return results;
}

export async function buildRenderMembers(uuids, { resolveActor = resolveActorFromUuid, buildMember = buildMemberData } = {}) {
  const unique = [...new Set(uuids)];
  const byUuid = new Map(await mapRenderEntries(unique, async uuid => {
    const actor = await resolveActor(uuid);
    return [uuid, actor ? { actor, member: await buildMember(actor) } : null];
  }));
  const entries = uuids.map(uuid => byUuid.get(uuid)).filter(Boolean);
  return { actors: entries.map(entry => entry.actor), members: entries.map(entry => entry.member) };
}
