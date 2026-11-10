import { SKILL_LEVELS } from '../src/constants/skillLevels.js';
import {
  MAX_MIN_GAMES,
  podiumPlaces,
  pointDiff,
  rankingOf,
  RANKING_RULES,
  standings,
} from '../src/utils/leaderboard.js';
import { isTakingPart, unrankedIds, waitlistOf } from '../src/state/tournamentReducer.js';
import { MAX_NICKNAME } from '../src/constants/members.js';
import {
  MAX_DESCRIPTION,
  MAX_PAYMENT_INFO,
  MAX_SUB_PASSCODE,
  MIN_SUB_PASSCODE,
  parseFee,
} from '../src/utils/eventInfo.js';

/**
 * The rules for events: their details, who can see them, starting and ending
 * them, capacity and self-registration. Pure, so they're easy to test; the
 * protocol applies them and the Durable Object stores the results.
 *
 * An event is a draft (only admins can see it), open for registration
 * (everyone can see it and sign up; any number at once), live (everyone, one
 * at a time) or ended (everyone, read-only).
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
  // Optional: what to expect, the fee in pesos (blank is free) and how to pay.
  const description = String(details?.description ?? '').trim();
  const fee = parseFee(details?.fee);
  const paymentInfo = String(details?.paymentInfo ?? '').trim();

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
  if (description.length > MAX_DESCRIPTION) {
    return { error: `Keep the description under ${MAX_DESCRIPTION} characters.` };
  }
  if (Number.isNaN(fee)) return { error: 'Enter the fee in pesos, like 200 or 150.50.' };
  if (paymentInfo.length > MAX_PAYMENT_INFO) {
    return { error: `Keep how to pay under ${MAX_PAYMENT_INFO} characters.` };
  }
  const ranking = validateRanking(details);
  if (ranking.error) return ranking;
  return {
    details: { name, location, startsAt, capacity, description, fee, paymentInfo, ...ranking.settings },
  };
}

/**
 * Checks an event's ranking settings (see rankingOf): `ranking` 'percent' or
 * 'wins', and `minGames` 'auto' or a whole number. Ones not given are left
 * out, so editing keeps what the event had.
 */
function validateRanking({ ranking, minGames }) {
  const settings = {};
  if (ranking !== undefined) {
    if (!RANKING_RULES.includes(ranking)) return { error: 'Pick how players are ranked.' };
    settings.ranking = ranking;
  }
  if (minGames !== undefined) {
    const valid =
      minGames === 'auto' || (Number.isInteger(minGames) && minGames >= 1 && minGames <= MAX_MIN_GAMES);
    if (!valid) {
      return { error: `Minimum games must be Auto or a whole number from 1 to ${MAX_MIN_GAMES}.` };
    }
    settings.minGames = minGames;
  }
  return { settings };
}

/** Admins see every event; everyone else never sees drafts. */
export function visibleEvents(events, isOrganizer) {
  return isOrganizer ? events : events.filter((e) => e.status !== 'draft');
}

/**
 * The events one connection may see: a sub-organizer (`subEventId`) sees only
 * the event they run; everyone else as in visibleEvents.
 */
export const eventsForSession = (events, session) =>
  session.subEventId
    ? events.filter((e) => e.id === session.subEventId)
    : visibleEvents(events, session.isOrganizer);

/**
 * Checks a sub-organizer passcode for an event: a sensible length, and not
 * one that already signs someone in (the organizer's, the owner's or another
 * event's sub-organizer's).
 */
export function validateSubPasscode(passcode, { eventId, pin, ownerPin, subPasscodes }) {
  const code = String(passcode ?? '').trim();
  if (code.length < MIN_SUB_PASSCODE) {
    return { error: `Use at least ${MIN_SUB_PASSCODE} characters for the passcode.` };
  }
  if (code.length > MAX_SUB_PASSCODE) {
    return { error: `Keep the passcode under ${MAX_SUB_PASSCODE} characters.` };
  }
  if (code === pin || code === ownerPin) {
    return { error: 'That passcode is already used to sign in. Pick another.' };
  }
  const taken = Object.entries(subPasscodes).some(([id, other]) => id !== eventId && other === code);
  if (taken) return { error: 'Another event already uses that passcode. Pick another.' };
  return { passcode: code };
}

export const canView = (event, isOrganizer) =>
  Boolean(event) && (isOrganizer || event.status !== 'draft');

/**
 * Ended events are read-only, except while an admin has reopened one for
 * edits (`editing`), when only corrections are allowed (see EDIT_ACTIONS).
 */
export const isWritable = (event) =>
  ['draft', 'open', 'live'].includes(event?.status) || isEditing(event);

/** An ended event reopened for corrections: it stays ended and never goes live. */
export const isEditing = (event) => event?.status === 'ended' && Boolean(event.editing);

/** The changes allowed on an event reopened for edits. */
export const EDIT_ACTIONS = ['EDIT_RESULT', 'SET_SKILL', 'SET_HIDE_TEAM_UPS'];

/** The changes allowed on an ended event even without reopening it. */
export const ENDED_ACTIONS = ['EDIT_RESULT', 'SET_HIDE_TEAM_UPS'];

/** Visitors can sign up while an event is open for registration or live. */
export const takesRegistrations = (event) => event?.status === 'open' || event?.status === 'live';

export const findEvent = (events, id) => events.find((e) => e.id === id);

export function createEvent(events, details, { id, now, courts = 0 }) {
  const event = {
    id,
    // New events rank by win %, with the minimum games set automatically.
    ranking: 'percent',
    minGames: 'auto',
    ...details,
    status: 'draft',
    createdAt: new Date(now).toISOString(),
    startedAt: null,
    endedAt: null,
    signups: 0,
    courts,
  };
  return { events: [...events, event], event };
}

export function updateEvent(events, id, details) {
  if (!findEvent(events, id)) return { error: "That event doesn't exist." };
  return { events: events.map((e) => (e.id === id ? { ...e, ...details } : e)) };
}

/** Publishes a draft so everyone can see it and register. */
export function openRegistration(events, id, now) {
  const event = findEvent(events, id);
  if (event?.status !== 'draft') return { error: 'Only a draft can be opened for registration.' };
  const openedAt = new Date(now).toISOString();
  return { events: events.map((e) => (e.id === id ? { ...e, status: 'open', openedAt } : e)) };
}

/** Takes an event open for registration back to a draft; sign-ups are kept. */
export function closeRegistration(events, id) {
  const event = findEvent(events, id);
  if (event?.status !== 'open') return { error: 'Registration isn’t open for that event.' };
  return { events: events.map((e) => (e.id === id ? { ...e, status: 'draft' } : e)) };
}

/**
 * Starts a draft or an event open for registration. Only one event can be
 * live, so another live event must be ended first. Ended events never go live
 * again; they can be reopened for edits instead.
 */
export function goLive(events, id, now) {
  const event = findEvent(events, id);
  if (!event) return { error: "That event doesn't exist." };
  if (event.status === 'live') return { events };
  if (event.status === 'ended') return { error: 'An ended event can’t go live again.' };
  const live = events.find((e) => e.status === 'live');
  if (live) return { error: `End “${live.name}” first: only one event can be live.` };

  const startedAt = event.startedAt ?? new Date(now).toISOString();
  return {
    events: events.map((e) => (e.id === id ? { ...e, status: 'live', startedAt, endedAt: null } : e)),
  };
}

/**
 * Takes a live event back to open for registration, e.g. after starting it by
 * mistake. Results so far are kept; the protocol calls off matches on court.
 */
export function backToRegistration(events, id) {
  const event = findEvent(events, id);
  if (event?.status !== 'live') return { error: 'Only a live event can go back to registration.' };
  return {
    events: events.map((e) => (e.id === id ? { ...e, status: 'open', startedAt: null } : e)),
  };
}

/** Removes an event for good (Super Settings). Its game state is deleted by the room. */
export function deleteEvent(events, id) {
  if (!findEvent(events, id)) return { error: "That event doesn't exist." };
  return { events: events.filter((e) => e.id !== id) };
}

/** Unlocks an ended event for corrections; it stays ended and never goes live. */
export function reopenForEdits(events, id) {
  const event = findEvent(events, id);
  if (event?.status !== 'ended') return { error: 'Only an ended event can be reopened for edits.' };
  if (event.editing) return { events };
  return { events: events.map((e) => (e.id === id ? { ...e, editing: true } : e)) };
}

/** Locks an event reopened for edits again, saving its final results. */
export function finishEditing(events, id, state) {
  const event = findEvent(events, id);
  if (!isEditing(event)) return { error: 'That event isn’t open for edits.' };
  return {
    events: events.map((e) =>
      e.id === id ? { ...e, editing: false, results: summarize(state, rankingOf(e)) } : e
    ),
  };
}

/** Bumped when the ranking rule changes, so stored podiums are worked out again. */
export const RANKING_VERSION = 3;

/**
 * The final results shown on a past event's card: the medal places of those
 * who played (ranked like the leaderboard, ties sharing a place, Team-up
 * players left out when hidden), how many took part and how many matches were
 * played. Stored on the event, so the list of events carries it without
 * sending every event's game state. Ranked by the event's `ranking` settings
 * (see rankingOf).
 */
export function summarize(state, ranking = rankingOf(null)) {
  const players = Object.values(state?.players ?? {});
  const { ranked, options } = standings(
    players.filter((p) => p.wins + p.losses > 0),
    state ? unrankedIds(state) : new Set(),
    ranking
  );
  const podium = podiumPlaces(ranked, options).map(({ player: p, place }) => ({
    name: p.name,
    wins: p.wins,
    losses: p.losses,
    diff: pointDiff(p),
    place,
  }));
  return {
    podium,
    players: players.filter(isTakingPart).length,
    matches: state?.matchHistory?.length ?? 0,
    ranking: RANKING_VERSION,
  };
}

export function endEvent(events, id, now, state) {
  const event = findEvent(events, id);
  if (!event || event.status !== 'live') return { error: 'Only a live event can be ended.' };
  const ended = {
    status: 'ended',
    endedAt: new Date(now).toISOString(),
    results: summarize(state, rankingOf(event)),
  };
  return { events: events.map((e) => (e.id === id ? { ...e, ...ended } : e)) };
}

/** Players taking part: not removed and not waitlisted (players on hold count). */
export const activePlayers = (state) => Object.values(state.players).filter(isTakingPart);

/** How many are on the waitlist. */
export const waitlistCount = (state) => waitlistOf(state).length;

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
  // Nicknames are unique across registered players and the waitlist.
  const taken = Object.values(state.players).some(
    (p) => !p.removed && p.name.toLowerCase() === name.toLowerCase()
  );
  if (taken) return { error: `“${name}” is already registered. Try another nickname.` };
  return { name };
}

/**
 * Whether a registration can be deleted. Admins can delete anyone, even on
 * court (that court's match is called off). Everyone else can only delete
 * their own registration (`isOwner`: made from their device), and only while
 * off court and before they've played; after that it's an admin's call.
 */
export function canUnregister(state, playerId, isOrganizer, isOwner = false) {
  const player = state.players[playerId];
  if (!player || player.removed) return { error: "That registration doesn't exist." };
  if (isOrganizer) return { ok: true };
  if (state.courts.some((c) => c.playerIds?.includes(playerId))) {
    return { error: `${player.name} is on a court right now.` };
  }
  if (!player.registered) return { error: 'Only the admin can remove players they added.' };
  if (player.wins + player.losses > 0) {
    return { error: `${player.name} has already played, so only the admin can remove them.` };
  }
  if (!isOwner) return { error: 'You can only delete your own registration.' };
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
