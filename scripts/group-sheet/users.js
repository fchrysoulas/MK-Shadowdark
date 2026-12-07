function getPrimaryActiveGm() {
  const activeGm = globalThis.game?.users?.activeGM;
  if (activeGm?.active && activeGm.isGM) return activeGm;
  return Array.from(globalThis.game?.users ?? [])
    .filter(user => user.active && user.isGM)
    .sort((a, b) => a.id.localeCompare(b.id))[0] ?? null;
}

function isPrimaryActiveGm(user = globalThis.game?.user) {
  return Boolean(user?.isGM && user.id && getPrimaryActiveGm()?.id === user.id);
}

function getGameUserById(userId) {
  if (!userId) return null;
  return globalThis.game?.users?.get?.(userId)
    ?? Array.from(globalThis.game?.users ?? []).find(user => user.id === userId)
    ?? null;
}

export {
  getPrimaryActiveGm,
  isPrimaryActiveGm,
  getGameUserById,
};
