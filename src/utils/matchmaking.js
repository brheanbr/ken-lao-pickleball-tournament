import { PLAYERS_PER_MATCH, SKILL_LEVELS } from '../constants/skillLevels';

export function gamesPlayed(player) {
  return player.wins + player.losses;
}

const skillIndex = (player) => SKILL_LEVELS.indexOf(player.skill);

const skillGap = (a, b) => Math.abs(skillIndex(a) - skillIndex(b));

const byGamesPlayed = (a, b) => gamesPlayed(a) - gamesPlayed(b);

/**
 * Picks the next doubles match from the queue (longest-waiting first).
 *
 * Fairness comes before skill so everyone plays an equal number of games:
 * - The player with the fewest games always plays (longest wait breaks ties).
 * - The other spots go to players with the fewest games, preferring the
 *   closest skill level, then the longest wait.
 *
 * Returns players in team order [A, A, B, B], or null if fewer than four wait.
 */
export function findNextMatch(queue) {
  if (queue.length < PLAYERS_PER_MATCH) return null;

  // Array sort is stable, so queue order (wait time) breaks every tie.
  const [anchor, ...others] = [...queue].sort(byGamesPlayed);
  const partners = others
    .sort((a, b) => byGamesPlayed(a, b) || skillGap(anchor, a) - skillGap(anchor, b))
    .slice(0, PLAYERS_PER_MATCH - 1);

  return balanceTeams([anchor, ...partners]);
}

/**
 * For mixed-level matches, pairs the strongest player with the weakest so
 * neither team is stacked. Same-level matches keep their order.
 */
function balanceTeams(players) {
  if (new Set(players.map((p) => p.skill)).size === 1) return players;

  const [low, lowMid, highMid, high] = [...players].sort(
    (a, b) => skillIndex(a) - skillIndex(b)
  );
  return [low, high, lowMid, highMid];
}

/** Splits four players into two teams of two. */
export function splitIntoTeams(players) {
  return [players.slice(0, 2), players.slice(2, 4)];
}
