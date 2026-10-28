import { PLAYERS_PER_MATCH, SKILL_LEVELS } from '../constants/skillLevels';

/**
 * How a matchup was chosen. Each new matchup rolls for one of these, weighted
 * by the MATCH_WEIGHTS setting (80/10/10 by default):
 * - games:  players with fewer games play together (the usual rule)
 * - record: players with similar win/loss records play together
 * - fresh:  players who have met each other least play together
 */
export const MATCH_MODES = ['games', 'record', 'fresh'];
export const DEFAULT_WEIGHTS = [80, 10, 10];

export function gamesPlayed(player) {
  return player.wins + player.losses;
}

const skillIndex = (player) => SKILL_LEVELS.indexOf(player.skill);

const skillGap = (a, b) => Math.abs(skillIndex(a) - skillIndex(b));

/**
 * Turns in the rotation: games played plus the games a latecomer was counted
 * as having played when they arrived, so they wait their turn like everyone
 * else instead of playing until they catch up. Only used for fairness;
 * stats shown on screen use real games.
 */
export function turnsTaken(player) {
  return gamesPlayed(player) + (player.gamesOffset ?? 0);
}

const byTurns = (a, b) => turnsTaken(a) - turnsTaken(b);

/** Win rate smoothed so a new player counts as 50%, not 0%. */
export const winRating = (player) => (player.wins + 1) / (gamesPlayed(player) + 2);

const pairKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);

const NO_MEETINGS = new Map();

/**
 * Counts how often each pair of players has been partners or opponents.
 * Matches recorded before ids were stored are skipped.
 */
export function buildMeetings(matchHistory) {
  const meetings = new Map();
  const add = (a, b, kind) => {
    const key = pairKey(a, b);
    const counts = meetings.get(key) ?? { partner: 0, opponent: 0 };
    counts[kind] += 1;
    meetings.set(key, counts);
  };

  for (const { playerIds } of matchHistory) {
    if (!playerIds) continue;
    const [a1, a2, b1, b2] = playerIds;
    add(a1, a2, 'partner');
    add(b1, b2, 'partner');
    for (const a of [a1, a2]) {
      for (const b of [b1, b2]) add(a, b, 'opponent');
    }
  }
  return meetings;
}

const timesMet = (meetings, a, b) => {
  const counts = meetings.get(pairKey(a.id, b.id));
  return counts ? counts.partner + counts.opponent : 0;
};

const timesPartnered = (meetings, a, b) => meetings.get(pairKey(a.id, b.id))?.partner ?? 0;

/** Turns a roll in [0, 1) into a mode, in proportion to the weights. */
export function pickMode(roll, weights = DEFAULT_WEIGHTS) {
  const total = weights.reduce((sum, w) => sum + w, 0);
  let threshold = 0;
  for (let i = 0; i < MATCH_MODES.length; i++) {
    threshold += weights[i] / total;
    if (roll < threshold) return MATCH_MODES[i];
  }
  // Rounding can leave a roll just past the last threshold.
  return MATCH_MODES[weights.findLastIndex((w) => w > 0)];
}

/**
 * Picks the next doubles match from the queue (longest-waiting first).
 *
 * Fairness comes first whatever the mode, counted in turns (see turnsTaken):
 * - The player with the fewest turns always plays (longest wait breaks ties).
 * - Anyone with fewer turns than the boundary (the turn count of the last
 *   open spot) always plays too.
 * - The mode only decides who fills the remaining spots from the players
 *   at the boundary, so nobody is skipped for someone with more turns.
 *
 * Returns players in team order [A, A, B, B], or null if fewer than four wait.
 */
export function findNextMatch(queue, { mode = 'games', meetings = NO_MEETINGS } = {}) {
  if (queue.length < PLAYERS_PER_MATCH) return null;

  // Array sort is stable, so queue order (wait time) breaks every tie.
  const [anchor, ...others] = [...queue].sort(byTurns);
  const boundary = turnsTaken(others[PLAYERS_PER_MATCH - 2]);
  const certain = others.filter((p) => turnsTaken(p) < boundary);
  const tier = others.filter((p) => turnsTaken(p) === boundary);

  const chosen = [anchor, ...certain];
  const needed = PLAYERS_PER_MATCH - chosen.length;
  const picked =
    mode === 'fresh'
      ? pickFreshest(tier, chosen, needed, meetings)
      : [...tier].sort(TIER_ORDER[mode](anchor, meetings)).slice(0, needed);

  return bestSplit([...chosen, ...picked], mode, meetings);
}

const TIER_ORDER = {
  // Closest skill, then fewest past meetings with the anchor.
  games: (anchor, meetings) => (a, b) =>
    skillGap(anchor, a) - skillGap(anchor, b) ||
    timesMet(meetings, anchor, a) - timesMet(meetings, anchor, b),

  // Closest win record, then closest skill.
  record: (anchor) => (a, b) =>
    Math.abs(winRating(a) - winRating(anchor)) - Math.abs(winRating(b) - winRating(anchor)) ||
    skillGap(anchor, a) - skillGap(anchor, b),
};

/**
 * Adds players one at a time, each the one who has met the players already
 * chosen the fewest times. Closest skill, then longest wait, break ties.
 */
function pickFreshest(tier, chosen, needed, meetings) {
  const group = [...chosen];
  const remaining = [...tier];
  const [anchor] = chosen;
  const metGroup = (p) => group.reduce((sum, g) => sum + timesMet(meetings, p, g), 0);

  while (group.length < chosen.length + needed) {
    let bestIndex = 0;
    for (let i = 1; i < remaining.length; i++) {
      const diff =
        metGroup(remaining[i]) - metGroup(remaining[bestIndex]) ||
        skillGap(anchor, remaining[i]) - skillGap(anchor, remaining[bestIndex]);
      if (diff < 0) bestIndex = i;
    }
    group.push(...remaining.splice(bestIndex, 1));
  }
  return group.slice(chosen.length);
}

// The three ways to split four players into two teams of two.
const SPLITS = [
  [0, 1, 2, 3],
  [0, 2, 1, 3],
  [0, 3, 1, 2],
];

/**
 * Chooses the most even teams (by skill level, or by win record in record
 * mode), then the split with the fewest repeat partnerships, so teammates
 * rotate. Ties keep the original order.
 */
function bestSplit(players, mode, meetings) {
  const strength = mode === 'record' ? winRating : skillIndex;
  let best = null;

  for (const order of SPLITS) {
    const [a1, a2, b1, b2] = order.map((i) => players[i]);
    const imbalance = Math.abs(strength(a1) + strength(a2) - strength(b1) - strength(b2));
    const repeats = timesPartnered(meetings, a1, a2) + timesPartnered(meetings, b1, b2);
    const better =
      !best ||
      imbalance < best.imbalance - 1e-9 ||
      (Math.abs(imbalance - best.imbalance) < 1e-9 && repeats < best.repeats);
    if (better) best = { team: [a1, a2, b1, b2], imbalance, repeats };
  }
  return best.team;
}

/** Splits four players into two teams of two. */
export function splitIntoTeams(players) {
  return [players.slice(0, 2), players.slice(2, 4)];
}
