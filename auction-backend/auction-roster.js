const LINEUP_SIZE = 9;
const BENCH_SIZE = 3;
const MAX_CHARACTER_ROSTER = LINEUP_SIZE + BENCH_SIZE;

function orderedManagers(managers) {
  return [...(managers || [])].sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
}

function isCharacterRosterFull(count) {
  return Number(count) >= MAX_CHARACTER_ROSTER;
}

function nextNominatorId(managers, currentId, eligibleIds) {
  const ordered = orderedManagers(managers);
  const eligible = new Set([...(eligibleIds || [])].map((id) => String(id)));
  if (!ordered.length || eligible.size === 0) {
    return null;
  }

  const startIndex = currentId == null || currentId === ''
    ? -1
    : ordered.findIndex((manager) => String(manager.id) === String(currentId));

  for (let step = 1; step <= ordered.length; step += 1) {
    const candidate = ordered[(startIndex + step + ordered.length) % ordered.length];
    if (eligible.has(String(candidate.id))) {
      return candidate.id;
    }
  }

  return null;
}

module.exports = {
  LINEUP_SIZE,
  BENCH_SIZE,
  MAX_CHARACTER_ROSTER,
  orderedManagers,
  isCharacterRosterFull,
  nextNominatorId,
};
