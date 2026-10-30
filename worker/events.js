import { SKILL_LEVELS } from '../src/constants/skillLevels.js';
import { pointDiff, rankPlayers } from '../src/utils/leaderboard.js';
import { MAX_NICKNAME } from '../src/constants/members.js';

/**
 * The rules for events: their details, who can see them, starting and ending
 * them, capacity and self-registration. Pure, so they're easy to test; the
 * protocol applies them and the Durable Object stores the results.
 *
 * An event is a draft (only admins can see it), live (everyone, one at a
 * time) or ended (everyone, read-only).
 */

export const MIN_CAPACITY = 4;
export const MAX_CAPACITY = 500;
export const MAX_NAME = 80;
export const MAX_LOCATION = 120;
export { MAX_NICKNAME };
// The level a registration gets if none (or an unknown one) is chosen.
export const REGISTERED_SKILL = 'Intermediate';

/** The chosen skill level, if it's a real one; otherwise the default. */
export const registeredSkill = (skill) =>
  SKILL_LEVELS.includes(skill) ? skill : REGISTERED_SKILL;

const DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

/** Checks and tidies the details an admin enters for an event. */
export function validateDetails(details) {
  const name = String(details?.name ?? '').trim();
  const location = String(details?.location ?? '').trim();
  const startsAt = String(details?.startsAt ?? '');
  const capacity = Number(details?.capacity);

  if (!name) return { error: 'Give the event a name.' };
  if (name.length > MAX_NAME) return { error: `Keep the name under ${MAX_NAME} characters.` };
  if (location.length > MAX_LOCATION) {
    return { error: `Keep the location under ${MAX_LOCATION} characters.` };
  }
  if (!DATE_TIME.test(startsAt) || Number.isNaN(Date.parse(startsAt))) {
    return { error: 'Pick a date and time.' };
  }
  if (!Number.isInteger(capacity) || capacity < MIN_CAPACITY || capacity > MAX_CAPACITY) {
    return { error: `Capacity must be a whole number from ${MIN_CAPACITY} to ${MAX_CAPACITY}.` };
  }
  return { details: { name, location, startsAt, capacity } };
}

/** Admins see every event; everyone else never sees drafts. */
export function visibleEvents(events, isOrganizer) {
  return isOrganizer ? events : events.filter((e) => e.status !== 'draft');
}

export const canView = (event, isOrganizer) =>
  Boolean(event) && (isOrganizer || event.status !== 'draft');

/** Ended events are read-only. */
export const isWritable = (event) => event?.status === 'draft' || event?.status === 'live';

export const findEvent = (events, id) => events.find((e) => e.id === id);

export function createEvent(events, details, { id, now }) {
  const event = {
    id,
    ...details,
    status: 'draft',
    createdAt: new Date(now).toISOString(),
    startedAt: null,
    endedAt: null,
  };
  return { events: [...events, event], event };
}

export function updateEvent(events, id, details) {
  if (!findEvent(events, id)) return { error: "That event doesn't exist." };
  return { events: events.map((e) => (e.id === id ? { ...e, ...details } : e)) };
}

/**
 * Starts a draft, or reopens an ended event. Only one event can be live, so
 * another live event must be ended first.
 */
export function goLive(events, id, now) {
  const event = findEvent(events, id);
  if (!event) return { error: "That event doesn't exist." };
  if (event.status === 'live') return { events };
  const live = events.find((e) => e.status === 'live');
  if (live) return { error: `End “${live.name}” first: only one event can be live.` };

  const startedAt = event.startedAt ?? new Date(now).toISOString();
  return {
    // A reopened event's results aren't final any more (undefined isn't stored).
    events: events.map((e) =>
      e.id === id ? { ...e, status: 'live', startedAt, endedAt: null, results: undefined } : e
    ),
  };
}

export const PODIUM_SIZE = 3;

/**
 * The final results shown on a past event's card: the top three players who
 * played (ranked like the leaderboard), how many took part and how many
 * matches were played. Stored on the event, so the list of events carries it
 * without sending every event's game state.
 */
export function summarize(state) {
  const players = Object.values(state?.players ?? {});
  const podium = rankPlayers(players.filter((p) => p.wins + p.losses > 0))
    .slice(0, PODIUM_SIZE)
    .map((p) => ({ name: p.name, wins: p.wins, losses: p.losses, diff: pointDiff(p) }));
  return {
    podium,
    players: players.filter((p) => !p.removed).length,
    matches: state?.matchHistory?.length ?? 0,
  };
}

export function endEvent(events, id, now, state) {
  const event = findEvent(events, id);
  if (!event || event.status !== 'live') return { error: 'Only a live event can be ended.' };
  const ended = {
    status: 'ended',
    endedAt: new Date(now).toISOString(),
    results: summarize(state),
  };
  return { events: events.map((e) => (e.id === id ? { ...e, ...ended } : e)) };
}

/** Players taking part: everyone not removed (players on hold count). */
export const activePlayers = (state) => Object.values(state.players).filter((p) => !p.removed);

export const isFull = (state, capacity) => activePlayers(state).length >= capacity;

export const fullMessage = (state, capacity) =>
  `Event is full (${activePlayers(state).length}/${capacity}).`;

/** Checks a nickname: present, short enough, and not already taken. */
export function validateNickname(state, nickname) {
  const name = String(nickname ?? '').trim();
  if (!name) return { error: 'Enter a nickname.' };
  if (name.length > MAX_NICKNAME) {
    return { error: `Keep your nickname under ${MAX_NICKNAME} characters.` };
  }
  const taken = activePlayers(state).some((p) => p.name.toLowerCase() === name.toLowerCase());
  if (taken) return { error: `“${name}” is already registered. Try another nickname.` };
  return { name };
}

/**
 * Whether a registration can be deleted. Admins can delete anyone who isn't
 * on court. Everyone else can only delete people who registered themselves,
 * haven't played yet and aren't on court; after that it's an admin's call.
 */
export function canUnregister(state, playerId, isOrganizer) {
  const player = state.players[playerId];
  if (!player || player.removed) return { error: "That registration doesn't exist." };
  if (state.courts.some((c) => c.playerIds?.includes(playerId))) {
    return { error: `${player.name} is on a court right now.` };
  }
  if (isOrganizer) return { ok: true };
  if (!player.registered) return { error: 'Only the admin can remove players they added.' };
  if (player.wins + player.losses > 0) {
    return { error: `${player.name} has already played, so only the admin can remove them.` };
  }
  return { ok: true };
}

/**
 * Turns the single event saved before events existed into an ended event,
 * so its results stay viewable under Past events.
 */
export function migrateLegacy(state, { id, now }) {
  const firstMatch = state.matchHistory?.[0];
  const firstTime = [firstMatch?.startedAt, firstMatch?.finishedAt]
    .map((t) => Date.parse(t))
    .find((t) => !Number.isNaN(t));
  const when = new Date(firstTime ?? now).toISOString();

  return {
    event: {
      id,
      name: 'Open Play',
      location: '',
      // Stored in UTC; the admin can correct it with Edit details.
      startsAt: when.slice(0, 16),
      capacity: Math.max(MIN_CAPACITY, Object.keys(state.players ?? {}).length),
      status: 'ended',
      createdAt: when,
      startedAt: when,
      endedAt: new Date(now).toISOString(),
    },
    state,
  };
}
