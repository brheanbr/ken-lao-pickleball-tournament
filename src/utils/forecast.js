import { buildMeetings, buildPartners, findNextMatch } from './matchmaking';

/**
 * Forecasts the next matchups from the players waiting, the way matchmaking
 * would pick them right now with its usual rule (games played).
 *
 * When too few are waiting, it assumes courts finish in the order they
 * started. It's only a forecast and changes nothing: courts can finish in a
 * different order, and some matchups use the win-record or fresh-opponents
 * rule, so the real matchups can differ. Matchups are decided when a court opens
 * rather than ahead, because choosing from everyone waiting at that moment
 * keeps partners and opponents varied.
 */
export function forecastMatches(state, count = 2) {
  const partners = buildPartners(state.teams ?? []);
  const meetings = buildMeetings(state.matchHistory);
  let waiting = state.queue.map((id) => state.players[id]);
  const courts = likelyToFinishFirst(state.courts);
  const matches = [];

  while (matches.length < count) {
    const match = findNextMatch(waiting, { meetings, partners });
    if (match) {
      matches.push(match);
      const ids = new Set(match.map((p) => p.id));
      waiting = waiting.filter((p) => !ids.has(p.id));
      continue;
    }
    // Not enough waiting: assume the next court to finish sends its players
    // back to the end of the line, one game further on.
    const court = courts.shift();
    if (!court) break;
    const returning = court.playerIds.map((id) => {
      const player = state.players[id];
      return { ...player, gamesOffset: (player.gamesOffset ?? 0) + 1 };
    });
    waiting = [...waiting, ...returning];
  }
  return matches;
}

// Courts in the order they'll likely free up: matches in play by start time,
// then matchups still waiting to start.
function likelyToFinishFirst(courts) {
  const playing = courts
    .filter((c) => c.playerIds && c.status !== 'pending')
    .sort((a, b) => String(a.startedAt).localeCompare(String(b.startedAt)));
  const pending = courts.filter((c) => c.playerIds && c.status === 'pending');
  return [...playing, ...pending];
}
