export const travelPromptTimers = new Map();
// Transport messages are short-lived. Bound both their lifetime and their count.
export class TravelMessageCache {
  constructor({ limit = 1000, ttl = 30 * 60 * 1000, now = Date.now } = {}) {
    this.limit = limit;
    this.ttl = ttl;
    this.now = now;
    this.entries = new Map();
  }

  prune() {
    const cutoff = this.now() - this.ttl;
    for (const [id, timestamp] of this.entries) {
      if (timestamp > cutoff) break;
      this.entries.delete(id);
    }
  }

  has(id) {
    this.prune();
    return this.entries.has(id);
  }

  add(id) {
    this.prune();
    this.entries.delete(id);
    this.entries.set(id, this.now());
    while (this.entries.size > this.limit) this.entries.delete(this.entries.keys().next().value);
    return this;
  }

  clear() { this.entries.clear(); }
  get size() { this.prune(); return this.entries.size; }
}

export const travelPromptChatMessagesSeen = new TravelMessageCache();
export const travelRollWaiters = new Set();
const travelMutations = new Map();

export function queueTravelMutation(groupUuid, operation) {
  const result = (travelMutations.get(groupUuid) ?? Promise.resolve()).then(operation);
  const tail = result.catch(() => {});
  travelMutations.set(groupUuid, tail);
  void tail.then(() => {
    if (travelMutations.get(groupUuid) === tail) travelMutations.delete(groupUuid);
  });
  return result;
}
