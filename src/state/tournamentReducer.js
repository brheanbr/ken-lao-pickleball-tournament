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
  autoStart: false, // start a court's next match as soon as its result is recorded
  hideTeamUps: false, // leave players who played as a Team-up out of the rankings
};

/**
 * How an event created from the event menu starts: no courts (the admin adds
 * them) and matches not started, so everyone can register first.
 */
export const newEventState = { ...initialState, courts: [], playStarted: false };

/**
 * Calls off every match on court when an event ends: no results are recorded
 * and the players go back to the front of Up Next (so nothing is lost if the
 * event is reopened). Courts are left empty, not refilled.
 */
export function cancelMatches(state) {
  const onCourt = state.courts.flatMap((c) => c.playerIds ?? []);
  if (onCourt.length === 0) return state;
  return {
    ...state,
    queue: [...onCourt, ...state.queue],
    courts: state.courts.map((c) => clearCourt(c)),
  };
}

/** A new event set up with `count` empty courts, matches not started. */
export const newEventStateWithCourts = (count) => ({
  ...newEventState,
  courts: Array.from({ length: count }, (_, i) => openCourt(i + 1)),
});

/**
 * Whether a player takes part in the event: not removed, and not on the
 * waitlist. Only they count towards capacity and can be matched.
 */
export const isTakingPart = (player) => !player.removed && !player.waitlisted;

/**
 * Players on the waitlist, in the order they signed up (earliest first, the
 * organizer's priority). Players from before sign-up times were kept stay in
 * the order they were added.
 */
export function waitlistOf(state) {
  const list = Object.values(state.players).filter((p) => p.waitlisted && !p.removed);
  return list
    .map((player, index) => ({ player, index }))
    .sort(
      (a, b) =>
        (a.player.registeredAt ?? '').localeCompare(b.player.registeredAt ?? '') || a.index - b.index
    )
    .map(({ player }) => player);
}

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

/**
 * Everyone who played at least one match as a Team-up pair, from the match
 * records, so pairs that split later still count.
 */
export function teamUpPlayerIds(state) {
  const ids = new Set();
  for (const match of state.matchHistory ?? []) {
    if (!match.teamUp || !match.playerIds) continue;
    splitIntoTeams(match.playerIds).forEach((team, side) => {
      if (match.teamUp[side]) team.forEach((id) => ids.add(id));
    });
  }
  return ids;
}

/** The players left out of the rankings: Team-up players, when hidden. */
export const unrankedIds = (state) => (state.hideTeamUps ? teamUpPlayerIds(state) : new Set());

const endTeamOf = (state, playerId) => teamsOf(state).filter((t) => !t.includes(playerId));

// A court is open (no players), pending (next matchup called, waiting for
// players to walk on) or playing (match in progress, accepting a result).
// matchedBy records which matchmaking rule (or the organizer) chose the players.
function openCourt(id, name) {
  const court = { id, playerIds: null, status: null, startedAt: null, matchedBy: null };
  return name ? { ...court, name } : court;
}

// Who changed something by hand (`by`: organizer, sub-organizer or owner),
// each once, in order. The server stamps `by` on the action from how the
// sender signed in; without it nothing is added.
const withRole = (roles = [], by) => (by && !roles.includes(by) ? [...roles, by] : roles);

/** Empties a court, keeping its name. */
const clearCourt = (court) => openCourt(court.id, court.name);

export const MAX_COURT_NAME = 24;

/**
 * How a court is shown: a number as "Court 7", any other name as given
 * ("Center Court"), and courts without a name by their id.
 */
export function courtLabel(court) {
  const name = court?.name?.trim();
  if (!name) return `Court ${court?.id}`;
  return /^\d+$/.test(name) ? `Court ${name}` : name;
}

/**
 * Checks a court's name: present, short enough, and not already used by
 * another court here (`exceptId` is the court being renamed). Returns the
 * tidied name, or an error.
 */
export function validCourtName(courts, name, exceptId = null) {
  const tidy = String(name ?? '').trim().replace(/\s+/g, ' ');
  if (!tidy) return { error: 'Give the court a number or name.' };
  if (tidy.length > MAX_COURT_NAME) {
    return { error: `Keep the court's name under ${MAX_COURT_NAME} characters.` };
  }
  const label = courtLabel({ name: tidy }).toLowerCase();
  if (courts.some((c) => c.id !== exceptId && courtLabel(c).toLowerCase() === label)) {
    return { error: `There's already a ${courtLabel({ name: tidy })}.` };
  }
  return { name: tidy };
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
  const next = fillOpenCourts(applyAction(state, action), action.match);
  return action.type === 'FINISH_MATCH' ? autoStartNext(next, action) : next;
}

/**
 * With auto-start on, the matchup a court calls up after a result starts
 * straight away, timed from when the result was recorded. Matchups called up
 * any other way still wait for Start Match. `autoStarted` lets the screen
 * show the countdown.
 */
function autoStartNext(state, { courtId, finishedAt }) {
  if (!state.autoStart) return state;
  return {
    ...state,
    courts: state.courts.map((c) =>
      c.id === courtId && isPending(c)
        ? { ...c, status: 'playing', startedAt: finishedAt, autoStarted: true }
        : c
    ),
  };
}

function applyAction(state, action) {
  switch (action.type) {
    case 'ADD_PLAYER': {
      // `hold`: they start On Hold, and the organizer puts them in the queue.
      const returning = returningPlayer(state, action.player);
      if (returning) return bringBack(state, returning, action.player, action.hold);

      const player = {
        ...action.player,
        wins: 0,
        losses: 0,
        pointsFor: 0,
        pointsAgainst: 0,
        gamesOffset: arrivalTurns(state),
      };
      return joinWaiting({ ...state, players: { ...state.players, [player.id]: player } }, player, action.hold);
    }

    case 'MOVE_TO_WAITLIST':
      return moveToWaitlist(state, action.playerId);

    case 'PROMOTE_PLAYER':
      return promotePlayer(state, action.playerId, action.hold);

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

    case 'RETURN_ALL':
      return returnAll(state);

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
            ? { ...c, status: 'playing', startedAt: action.startedAt, autoStarted: false }
            : c
        ),
      };

    case 'FINISH_MATCH':
      return finishMatch(state, action);

    case 'STOP_MATCH':
      // Calls off a match in play without a result: the court goes back to
      // Next up with the same players, so the organizer can change the
      // matchup, remove the court (players return to the front of Up Next) or
      // start again. The clock resets.
      return {
        ...state,
        courts: state.courts.map((c) =>
          c.id === action.courtId && isPlaying(c)
            ? { ...c, status: 'pending', startedAt: null, autoStarted: false }
            : c
        ),
      };

    case 'EDIT_RESULT':
      return editResult(state, action);

    case 'SET_AUTO_START':
      return { ...state, autoStart: Boolean(action.on) };

    case 'SET_HIDE_TEAM_UPS':
      return { ...state, hideTeamUps: Boolean(action.on) };

    case 'CHANGE_MATCHUP':
      return changeMatchup(state, action.courtId, action.playerIds, action);

    case 'ADD_COURT': {
      // Without a name the court is known by its number, as before.
      const nextId = Math.max(0, ...state.courts.map((c) => c.id)) + 1;
      if (action.name === undefined) return { ...state, courts: [...state.courts, openCourt(nextId)] };
      const valid = validCourtName(state.courts, action.name);
      if (valid.error) return state;
      return { ...state, courts: [...state.courts, openCourt(nextId, valid.name)] };
    }

    case 'RENAME_COURT': {
      const valid = validCourtName(state.courts, action.name, action.courtId);
      if (valid.error || !state.courts.some((c) => c.id === action.courtId)) return state;
      return {
        ...state,
        courts: state.courts.map((c) => (c.id === action.courtId ? { ...c, name: valid.name } : c)),
      };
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
    // The court's name then, so history reads right after a rename or removal.
    courtName: courtLabel(court),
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
    // A matchup picked by hand keeps who changed it (see withRole) and how.
    ...(court.matchedBy === 'organizer'
      ? { matchupChangedBy: court.changedBy ?? [], matchupChanges: court.matchupChanges ?? [] }
      : {}),
  };

  // Players who just finished go to the back of the queue.
  return {
    ...state,
    players,
    queue: [...state.queue, ...court.playerIds],
    courts: state.courts.map((c) => (c.id === courtId ? clearCourt(c) : c)),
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
/**
 * A removed player in this event who is being added again: the same person
 * on the members and guests list (memberId), or, for players not linked to
 * the list, the same name (any case). Null for someone new.
 */
export function returningPlayer(state, player) {
  const name = String(player?.name ?? '').trim().toLowerCase();
  return (
    Object.values(state.players).find(
      (p) =>
        p.removed &&
        (p.memberId && player?.memberId
          ? p.memberId === player.memberId
          : p.name.toLowerCase() === name)
    ) ?? null
  );
}

/**
 * Puts a removed player back in the event with their record (wins, losses,
 * points) intact, so the leaderboard keeps one row for them and drops the
 * Out badge. Details from the new add (skill, list link) are taken on. Like
 * a latecomer, they join the end of the queue level with the players waiting,
 * with no catch-up games.
 */
function bringBack(state, returning, details, hold = false) {
  const { id: _newId, ...latest } = details;
  const level = Math.max(arrivalTurns(state), turnsTaken(returning));
  const player = {
    ...returning,
    ...latest,
    removed: false,
    gamesOffset: (returning.gamesOffset ?? 0) + level - turnsTaken(returning),
  };
  // Coming back to a full event puts them on the waitlist.
  return joinWaiting({ ...state, players: { ...state.players, [returning.id]: player } }, player, hold);
}

/**
 * Where a player who has just joined waits: the waitlist (they're only marked
 * `waitlisted`), On Hold when `hold` is set, or else the end of the queue.
 */
function joinWaiting(state, player, hold) {
  if (player.waitlisted) return state;
  return hold
    ? { ...state, onHold: [...heldIds(state), player.id] }
    : { ...state, queue: [...state.queue, player.id] };
}

/**
 * Moves a waiting player (in Up Next or on hold, not on court) to the
 * waitlist: they keep their record but stop counting towards capacity and
 * aren't matched. A Team-up they were in ends.
 */
function moveToWaitlist(state, playerId) {
  const player = state.players[playerId];
  const waiting = state.queue.includes(playerId) || heldIds(state).includes(playerId);
  if (!player || !waiting || player.waitlisted) return state;
  return {
    ...state,
    players: { ...state.players, [playerId]: { ...player, waitlisted: true } },
    queue: state.queue.filter((id) => id !== playerId),
    onHold: heldIds(state).filter((id) => id !== playerId),
    teams: endTeamOf(state, playerId),
  };
}

/**
 * Moves someone off the waitlist into the event (the server checks there's a
 * free spot). Like a latecomer, they join the end of Up Next level with the
 * players waiting, with no catch-up games; or On Hold, with `hold`.
 */
function promotePlayer(state, playerId, hold = false) {
  const player = state.players[playerId];
  if (!player?.waitlisted || player.removed) return state;
  const level = Math.max(arrivalTurns(state), turnsTaken(player));
  const { waitlisted: _was, ...rest } = player;
  const promoted = { ...rest, gamesOffset: (player.gamesOffset ?? 0) + level - turnsTaken(player) };
  return joinWaiting({ ...state, players: { ...state.players, [playerId]: promoted } }, promoted, hold);
}

function arrivalTurns(state) {
  const held = heldIds(state);
  const waiting = state.queue.map((id) => state.players[id]);
  // Players on hold or removed have missed turns, so they never set the level.
  const field =
    waiting.length > 0
      ? waiting
      : Object.values(state.players).filter((p) => isTakingPart(p) && !held.includes(p.id));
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
 * Puts everyone on hold back in the queue, in the order they were held, a
 * Team-up pair together. Each joins level with the players waiting, as with
 * Back in.
 */
function returnAll(state) {
  let next = state;
  for (const id of heldIds(state)) {
    if (heldIds(next).includes(id)) next = returnPlayers(next, withPartner(next, id));
  }
  return next;
}

/**
 * Deletes a registration completely: unlike Remove there's no record to keep.
 * A Team-up they were in ends. If they're on a court (only admins can do
 * that), its match is called off without a result and the other players go
 * to the front of the queue; the court then calls up a new matchup.
 */
function unregisterPlayer(state, playerId) {
  if (!state.players[playerId]) return state;
  const court = state.courts.find((c) => c.playerIds?.includes(playerId));
  const others = court ? court.playerIds.filter((id) => id !== playerId) : [];

  const { [playerId]: _deleted, ...players } = state.players;
  return {
    ...state,
    players,
    courts: court ? state.courts.map((c) => (c === court ? clearCourt(c) : c)) : state.courts,
    queue: [...others, ...state.queue.filter((id) => id !== playerId)],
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

/** Adds a result to a side's records; `sign` -1 takes one back off. */
function recordTeamResult(players, teamIds, pointsFor, pointsAgainst, sign = 1) {
  const won = pointsFor > pointsAgainst;
  const updated = { ...players };

  for (const id of teamIds) {
    const player = players[id];
    // A deleted registration has no record left to change.
    if (!player) continue;
    updated[id] = {
      ...player,
      wins: player.wins + sign * (won ? 1 : 0),
      losses: player.losses + sign * (won ? 0 : 1),
      pointsFor: player.pointsFor + sign * pointsFor,
      pointsAgainst: player.pointsAgainst + sign * pointsAgainst,
    };
  }
  return updated;
}

/**
 * Corrects a recorded result: the old scores come off the players' records
 * and the new ones go on, so wins, losses and points (and the leaderboard)
 * end up as if the right score had been entered. The match keeps its first
 * scores as `originalScores` and is marked with `editedAt`; `editedBy` says
 * who corrected it (see withRole) and `scoreEdits` lists each correction with
 * the scores before and after. Matches recorded
 * before player ids were kept can't be corrected.
 */
function editResult(state, { matchId, scores, editedAt, by, at }) {
  const [scoreA, scoreB] = scores ?? [];
  const match = state.matchHistory.find((m) => m.id === matchId);
  if (!match?.playerIds || !isValidResult(scoreA, scoreB)) return state;
  const [oldA, oldB] = match.scores;
  if (oldA === scoreA && oldB === scoreB) return state;

  const [teamA, teamB] = splitIntoTeams(match.playerIds);
  let players = recordTeamResult(state.players, teamA, oldA, oldB, -1);
  players = recordTeamResult(players, teamB, oldB, oldA, -1);
  players = recordTeamResult(players, teamA, scoreA, scoreB);
  players = recordTeamResult(players, teamB, scoreB, scoreA);

  const edited = {
    ...match,
    scores: [scoreA, scoreB],
    originalScores: match.originalScores ?? match.scores,
    editedAt: editedAt ?? null,
    editedBy: withRole(match.editedBy, by),
    scoreEdits: [
      ...(match.scoreEdits ?? []),
      { by: by ?? null, at: at ?? editedAt ?? null, from: [oldA, oldB], to: [scoreA, scoreB] },
    ],
  };
  return {
    ...state,
    players,
    matchHistory: state.matchHistory.map((m) => (m.id === matchId ? edited : m)),
  };
}

/**
 * Replaces a court's matchup with hand-picked players. Players can come from
 * the court itself or the queue; anyone bumped off goes to the front of the
 * queue so they don't lose their turn.
 */
function changeMatchup(state, courtId, playerIds, { by, at }) {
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
  // Each change by hand, with the lineups before and after as names in team
  // order, so match history can show what changed.
  const names = (ids) => ids.map((id) => state.players[id]?.name ?? '?');
  const change = { by: by ?? null, at: at ?? null, from: names(current), to: names(playerIds) };
  return {
    ...state,
    queue: [...bumped, ...state.queue.filter((id) => !playerIds.includes(id))],
    courts: state.courts.map((c) =>
      c.id === courtId
        ? {
            ...c,
            playerIds,
            matchedBy: 'organizer',
            changedBy: withRole(c.changedBy, by),
            matchupChanges: [...(c.matchupChanges ?? []), change],
          }
        : c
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
