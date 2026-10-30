// Visitors need a couple of letters before anyone is suggested.
export const MIN_LOOKUP = 2;
export const MAX_SUGGESTIONS = 3;

/**
 * People on the members and guests list whose nickname, or a word in it,
 * starts with what's been typed (any case), best matches first: whole
 * nickname, then a word. `exclude` holds nicknames to leave out, such as
 * people already in the event.
 */
export function matchPeople(members, query, { exclude = [], limit = MAX_SUGGESTIONS } = {}) {
  const q = String(query ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
  if (!q) return [];
  const skip = new Set(exclude.map((name) => name.toLowerCase()));
  const rank = (name) => {
    const lower = name.toLowerCase();
    if (lower.startsWith(q)) return 0;
    return lower.split(' ').some((word) => word.startsWith(q)) ? 1 : -1;
  };
  return members
    .filter((m) => !skip.has(m.name.toLowerCase()))
    .map((m) => ({ person: m, rank: rank(m.name) }))
    .filter(({ rank: r }) => r >= 0)
    .sort((a, b) => a.rank - b.rank || a.person.name.localeCompare(b.person.name))
    .slice(0, limit)
    .map(({ person }) => person);
}
