import { PLAYERS_PER_MATCH } from '../constants/skillLevels';
import {
  buildMeetings,
  findNextMatch,
  pickMode,
  splitIntoTeams,
  turnsTaken,
} from '../utils/matchmaking';
import { seededRandom } from '../utils/random';
import { isValidResult } from '../utils/results';

const DEFAULT_COURT_COUNT = 2;

export const initialState = {
  players: {}, // id -> player with stats
  queue: [], // player ids, longest-waiting first
  courts: Array.from({ length: DEFAULT_COURT_COUNT }, (_, i) => openCourt(i + 1)),
  matchHistory: [], // finished matches, oldest first
  onHold: [], // player ids taking a break: kept with their stats, never matched
};

// Events saved before the hold list existed don't have one.
const heldIds = (state) => state.onHold ?? [];

// A court is open (no players), pending (next matchup called, waiting for
// players to walk on) or playing (match in progress, accepting a result).
// matchedBy records which matchmaking rule (or the organizer) chose the players.
function openCourt(id) {
  return { id, playerIds: null, status: null, startedAt: null, matchedBy: null };
}

export const isPending = (court) => court.playerIds !== null && court.status === 'pending';

// Courts saved before the pending stage existed have no status: they are playing.
export const isPlaying = (court) => court.playerIds !== null && court.status !== 'pending';

/**
 * Every change is followed by auto-queueing, so each open court always shows
 * the next matchup while enough players are waiting.
 *
 * The server adds `match: { seed, weights }` to each action, which decides the
 * matchmaking rule for each new matchup. Without it (as in tests) every
 * matchup uses the usual games-played rule.
 */
export function tournamentReducer(state, action) {
  return fillOpenCourts(applyAction(state, action), action.match);
}

function applyAction(state, action) {
  switch (action.type) {
    case 'ADD_PLAYER': {
      const player = {
        ...action.player,
        wins: 0,
        losses: 0,
        pointsFor: 0,
        pointsAgainst: 0,
        gamesOffset: arrivalTurns(state),
      };
      return {
        ...state,
        players: { ...state.players, [player.id]: player },
        queue: [...state.queue, player.id],
      };
    }

    case 'REMOVE_PLAYER': {
      // Only waiting players can be removed; players on court finish first.
      // They leave the event for good, but their record stays on the
      // leaderboard (marked Out).
      if (!state.queue.includes(action.playerId)) return state;

      const player = state.players[action.playerId];
      return {
        ...state,
        players: { ...state.players, [action.playerId]: { ...player, removed: true } },
        queue: state.queue.filter((id) => id !== action.playerId),
      };
    }

    case 'HOLD_PLAYER':
      // Only waiting players can be held; players on court finish first.
      if (!state.queue.includes(action.playerId)) return state;
      return {
        ...state,
        queue: state.queue.filter((id) => id !== action.playerId),
        onHold: [...heldIds(state), action.playerId],
      };

    case 'RETURN_PLAYER':
      return returnPlayer(state, action.playerId);

    case 'START_MATCH':
      return {
        ...state,
        courts: state.courts.map((c) =>
          c.id === action.courtId && isPending(c)
            ? { ...c, status: 'playing', startedAt: action.startedAt }
            : c
        ),
      };

    case 'FINISH_MATCH':
      return finishMatch(state, action);

    case 'CHANGE_MATCHUP':
      return changeMatchup(state, action.courtId, action.playerIds);

    case 'ADD_COURT': {
      const nextId = Math.max(0, ...state.courts.map((c) => c.id)) + 1;
      return { ...state, courts: [...state.courts, openCourt(nextId)] };
    }

    case 'REMOVE_COURT':
      return removeCourt(state, action.courtId);

    case 'RESET_EVENT':
      return initialState;

    default:
      return state;
  }
}

function finishMatch(state, { courtId, scores, finishedAt }) {
  const [scoreA, scoreB] = scores;
  const court = state.courts.find((c) => c.id === courtId);
  if (!court || !isPlaying(court) || !isValidResult(scoreA, scoreB)) return state;

  const [teamA, teamB] = splitIntoTeams(court.playerIds);
  let players = recordTeamResult(state.players, teamA, scoreA, scoreB);
  players = recordTeamResult(players, teamB, scoreB, scoreA);

  // Names are copied so history stays readable if a player is later removed.
  const teamNames = (ids) => ids.map((id) => state.players[id].name);
  const match = {
    id: state.matchHistory.length + 1,
    courtId,
    teams: [teamNames(teamA), teamNames(teamB)],
    // Ids in team order, so matchmaking can count who has met whom.
    playerIds: court.playerIds,
    scores: [scoreA, scoreB],
    // Courts started before timing existed have no start time.
    startedAt: court.startedAt ?? null,
    finishedAt,
    durationMs: court.startedAt ? Date.parse(finishedAt) - Date.parse(court.startedAt) : null,
  };

  // Players who just finished go to the back of the queue.
  return {
    ...state,
    players,
    queue: [...state.queue, ...court.playerIds],
    courts: state.courts.map((c) => (c.id === courtId ? openCourt(c.id) : c)),
    matchHistory: [...state.matchHistory, match],
  };
}

/**
 * The turns a newly arrived player is counted as having taken, so they start
 * level with the players waiting instead of getting catch-up games: the
 * fewest turns in the queue, or among everyone if nobody is waiting.
 *
 * The queue comes first because players on court can be a game behind it;
 * levelling with them would let a latecomer jump the whole line.
 */
function arrivalTurns(state) {
  const held = heldIds(state);
  const waiting = state.queue.map((id) => state.players[id]);
  // Players on hold or removed have missed turns, so they never set the level.
  const field =
    waiting.length > 0
      ? waiting
      : Object.values(state.players).filter((p) => !p.removed && !held.includes(p.id));
  return field.length > 0 ? Math.min(...field.map(turnsTaken)) : 0;
}

/**
 * Puts a player on hold back at the end of the queue. Like a latecomer, they
 * start level with the players waiting rather than catching up on the games
 * they missed; their turns never go down.
 */
function returnPlayer(state, playerId) {
  if (!heldIds(state).includes(playerId)) return state;

  const player = state.players[playerId];
  const missedTurns = Math.max(0, arrivalTurns(state) - turnsTaken(player));
  return {
    ...state,
    players: {
      ...state.players,
      [playerId]: { ...player, gamesOffset: (player.gamesOffset ?? 0) + missedTurns },
    },
    queue: [...state.queue, playerId],
    onHold: heldIds(state).filter((id) => id !== playerId),
  };
}

function recordTeamResult(players, teamIds, pointsFor, pointsAgainst) {
  const won = pointsFor > pointsAgainst;
  const updated = { ...players };

  for (const id of teamIds) {
    const player = players[id];
    updated[id] = {
      ...player,
      wins: player.wins + (won ? 1 : 0),
      losses: player.losses + (won ? 0 : 1),
      pointsFor: player.pointsFor + pointsFor,
      pointsAgainst: player.pointsAgainst + pointsAgainst,
    };
  }
  return updated;
}

/**
 * Replaces a court's matchup with hand-picked players. Players can come from
 * the court itself or the queue; anyone bumped off goes to the front of the
 * queue so they don't lose their turn.
 */
function changeMatchup(state, courtId, playerIds) {
  const court = state.courts.find((c) => c.id === courtId);
  if (!court?.playerIds) return state;

  const current = court.playerIds;
  const available = new Set([...current, ...state.queue]);
  const isValid =
    playerIds.length === PLAYERS_PER_MATCH &&
    new Set(playerIds).size === PLAYERS_PER_MATCH &&
    playerIds.every((id) => available.has(id));
  if (!isValid) return state;

  const bumped = current.filter((id) => !playerIds.includes(id));
  return {
    ...state,
    queue: [...bumped, ...state.queue.filter((id) => !playerIds.includes(id))],
    courts: state.courts.map((c) =>
      c.id === courtId ? { ...c, playerIds, matchedBy: 'organizer' } : c
    ),
  };
}

// A playing court can't be removed so no match is lost. A pending court's
// players go back to the front of the queue so they keep their turn.
function removeCourt(state, courtId) {
  const court = state.courts.find((c) => c.id === courtId);
  if (!court || isPlaying(court)) return state;

  return {
    ...state,
    queue: [...(court.playerIds ?? []), ...state.queue],
    courts: state.courts.filter((c) => c.id !== courtId),
  };
}

function fillOpenCourts(state, match) {
  let { queue, courts } = state;
  const random = match ? seededRandom(match.seed) : null;
  let meetings = null;

  for (const court of state.courts) {
    if (court.playerIds) continue;

    const waiting = queue.map((id) => state.players[id]);
    if (waiting.length < PLAYERS_PER_MATCH) break;

    const mode = random ? pickMode(random(), match.weights) : 'games';
    meetings ??= buildMeetings(state.matchHistory);
    const matchIds = findNextMatch(waiting, { mode, meetings }).map((p) => p.id);

    queue = queue.filter((id) => !matchIds.includes(id));
    courts = courts.map((c) =>
      c.id === court.id
        ? { ...c, playerIds: matchIds, status: 'pending', matchedBy: mode }
        : c
    );
  }

  return courts === state.courts ? state : { ...state, queue, courts };
}
