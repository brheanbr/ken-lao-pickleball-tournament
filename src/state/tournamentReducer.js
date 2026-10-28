import { PLAYERS_PER_MATCH, SKILL_LEVELS } from '../constants/skillLevels';
import {
  buildMeetings,
  buildPartners,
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
  teams: [], // Team-up pairs [idA, idB]: partners for the rest of the session
};

/**
 * How an event created from the event menu starts: no courts (the admin adds
 * them) and matches not started, so everyone can register first.
 */
export const newEventState = { ...initialState, courts: [], playStarted: false };

// Events saved before the hold list or Team-ups existed don't have them.
const heldIds = (state) => state.onHold ?? [];
const teamsOf = (state) => state.teams ?? [];

/** The id of the player's Team-up partner, or null. */
export function partnerOf(state, playerId) {
  const team = teamsOf(state).find((t) => t.includes(playerId));
  return team ? team.find((id) => id !== playerId) : null;
}

// The player and, if they have one, their Team-up partner: they move together.
function withPartner(state, playerId) {
  const partner = partnerOf(state, playerId);
  return partner ? [playerId, partner] : [playerId];
}

const endTeamOf = (state, playerId) => teamsOf(state).filter((t) => !t.includes(playerId));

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
      // leaderboard (marked Out). A Team-up ends; the partner stays queued.
      if (!state.queue.includes(action.playerId)) return state;

      const player = state.players[action.playerId];
      return {
        ...state,
        players: { ...state.players, [action.playerId]: { ...player, removed: true } },
        queue: state.queue.filter((id) => id !== action.playerId),
        teams: endTeamOf(state, action.playerId),
      };
    }

    case 'HOLD_PLAYER': {
      // Only waiting players can be held; players on court finish first.
      // A Team-up partner is held too.
      const ids = withPartner(state, action.playerId);
      if (!ids.every((id) => state.queue.includes(id))) return state;
      return {
        ...state,
        queue: state.queue.filter((id) => !ids.includes(id)),
        onHold: [...heldIds(state), ...ids],
      };
    }

    case 'RETURN_PLAYER':
      return returnPlayers(state, withPartner(state, action.playerId));

    case 'SET_SKILL': {
      const player = state.players[action.playerId];
      if (!player || !SKILL_LEVELS.includes(action.skill)) return state;
      return {
        ...state,
        players: { ...state.players, [action.playerId]: { ...player, skill: action.skill } },
      };
    }

    case 'UNREGISTER_PLAYER':
      return unregisterPlayer(state, action.playerId);

    case 'TEAM_UP':
      return teamUp(state, action.playerIds);

    case 'CANCEL_TEAM_UP': {
      // Only while both partners are on hold; they stay there as singles.
      const ids = withPartner(state, action.playerId);
      if (ids.length !== 2 || !ids.every((id) => heldIds(state).includes(id))) return state;
      return { ...state, teams: endTeamOf(state, action.playerId) };
    }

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

    case 'START_PLAY':
      return { ...state, playStarted: true };

    case 'RESET_EVENT':
      // Events created from the event menu go back to how they started.
      return state.playStarted === undefined ? initialState : newEventState;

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
    // Which sides were Team-up pairs, kept so history stays right if they split later.
    teamUp: [teamA, teamB].map(([a, b]) => partnerOf(state, a) === b),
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
 * Puts players on hold (one, or a Team-up pair together) back at the end of
 * the queue. Like latecomers, they start level with the players waiting
 * rather than catching up on games they missed, and a pair is levelled to the
 * same turns so they stay together. Turns never go down.
 */
function returnPlayers(state, ids) {
  if (!ids.every((id) => heldIds(state).includes(id))) return state;

  const level = Math.max(arrivalTurns(state), ...ids.map((id) => turnsTaken(state.players[id])));
  const players = { ...state.players };
  for (const id of ids) {
    const player = players[id];
    const missedTurns = level - turnsTaken(player);
    players[id] = { ...player, gamesOffset: (player.gamesOffset ?? 0) + missedTurns };
  }
  return {
    ...state,
    players,
    queue: [...state.queue, ...ids],
    onHold: heldIds(state).filter((id) => !ids.includes(id)),
  };
}

/**
 * Deletes a registration completely: unlike Remove there's no record to keep.
 * Players on court can't be deleted; a Team-up they were in ends.
 */
function unregisterPlayer(state, playerId) {
  const onCourt = state.courts.some((c) => c.playerIds?.includes(playerId));
  if (!state.players[playerId] || onCourt) return state;

  const { [playerId]: _deleted, ...players } = state.players;
  return {
    ...state,
    players,
    queue: state.queue.filter((id) => id !== playerId),
    onHold: heldIds(state).filter((id) => id !== playerId),
    teams: endTeamOf(state, playerId),
  };
}

/**
 * Locks two players on hold together as partners for the rest of the session.
 * They join the end of the queue side by side and always play on one side.
 */
function teamUp(state, playerIds) {
  const [a, b] = playerIds ?? [];
  const isValid =
    a !== b &&
    [a, b].every((id) => heldIds(state).includes(id) && !partnerOf(state, id));
  if (!isValid) return state;

  return returnPlayers({ ...state, teams: [...teamsOf(state), [a, b]] }, [a, b]);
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
    playerIds.every((id) => available.has(id)) &&
    keepsTeamsTogether(state, playerIds);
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

/**
 * True when every Team-up player in the lineup has their partner on the same
 * side (slots 0–1 or 2–3).
 */
export function keepsTeamsTogether(state, playerIds) {
  const side = (id) => Math.floor(playerIds.indexOf(id) / 2);
  return playerIds.every((id) => {
    const partner = partnerOf(state, id);
    return !partner || (playerIds.includes(partner) && side(partner) === side(id));
  });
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
  // Until the admin starts matches, everyone waits in Up Next (so visitors can
  // still change registrations). Older events have no flag: always started.
  if (state.playStarted === false) return state;

  let { queue, courts } = state;
  const random = match ? seededRandom(match.seed) : null;
  const partners = buildPartners(teamsOf(state));
  let meetings = null;

  for (const court of state.courts) {
    if (court.playerIds) continue;

    const waiting = queue.map((id) => state.players[id]);
    if (waiting.length < PLAYERS_PER_MATCH) break;

    const mode = random ? pickMode(random(), match.weights) : 'games';
    meetings ??= buildMeetings(state.matchHistory);
    const picked = findNextMatch(waiting, { mode, meetings, partners });
    if (!picked) break;
    const matchIds = picked.map((p) => p.id);

    queue = queue.filter((id) => !matchIds.includes(id));
    courts = courts.map((c) =>
      c.id === court.id
        ? { ...c, playerIds: matchIds, status: 'pending', matchedBy: mode }
        : c
    );
  }

  return courts === state.courts ? state : { ...state, queue, courts };
}
