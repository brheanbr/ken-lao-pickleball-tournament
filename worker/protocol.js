import {
  cancelMatches,
  newEventStateWithCourts,
  returningPlayer,
  tournamentReducer,
} from '../src/state/tournamentReducer.js';
import { MAX_COURTS, MIN_COURTS, parseCourts } from '../src/utils/eventInfo.js';
import { DEFAULT_WEIGHTS, MATCH_MODES } from '../src/utils/matchmaking.js';
import {
  registeredSkill,
  canUnregister,
  activePlayers,
  waitlistCount,
  backToRegistration,
  canView,
  closeRegistration,
  createEvent,
  deleteEvent,
  EDIT_ACTIONS,
  ENDED_ACTIONS,
  endEvent,
  findEvent,
  finishEditing,
  fullMessage,
  goLive,
  isEditing,
  isFull,
  isWritable,
  openRegistration,
  reopenForEdits,
  summarize,
  takesRegistrations,
  updateEvent,
  validateDetails,
  validateNickname,
  visibleEvents,
} from './events.js';
import { addPerson, deletePerson, findByName, updatePerson } from './members.js';
import { matchPeople, MIN_LOOKUP } from '../src/utils/nicknames.js';

// After this many wrong passcodes within the window, all passcode attempts
// are refused until the window ends.
export const MAX_FAILURES = 5;
export const LOCKOUT_MS = 60_000;

export const NO_FAILURES = { count: 0, since: 0 };

/**
 * Reads the MATCH_WEIGHTS setting: the chances of the games-played, win-record
 * and fresh-opponents rules, e.g. "80,10,10". Anything unusable falls back to
 * the default so a typo can't stop matchmaking.
 */
export function parseWeights(text) {
  if (typeof text !== 'string') return DEFAULT_WEIGHTS;
  const weights = text.split(/[\s,/]+/).filter(Boolean).map(Number);
  const valid =
    weights.length === MATCH_MODES.length &&
    weights.every((w) => Number.isFinite(w) && w >= 0) &&
    weights.some((w) => w > 0);
  return valid ? weights : DEFAULT_WEIGHTS;
}

// Messages that work on one event's game state, which the Durable Object
// loads before calling handleMessage.
const EVENT_MESSAGES = new Set([
  'subscribe',
  'action',
  'register',
  'addPlayer',
  'unregister',
  'endEvent',
  'backToRegistration',
  'finishEditing',
]);

/** The event whose game state a message needs, if any. */
export function targetEventId(message) {
  try {
    const msg = JSON.parse(message);
    return EVENT_MESSAGES.has(msg?.type) && typeof msg.eventId === 'string' ? msg.eventId : null;
  } catch {
    return null;
  }
}

/**
 * Handles one message from a connected browser. Pure, so the Durable Object is
 * a thin wrapper that loads and stores state and does the sending.
 *
 * Inputs: the raw message; this connection's session ({ isOrganizer, eventId });
 * the list of events; the roster of members and guests; the target event's id
 * and game state (see targetEventId); and the passcode, clock, failure count,
 * matchmaking seed and weights, and an id for a newly created event,
 * registration or person.
 *
 * Returns the new session, failures, events, roster and game state, replies to
 * the sender, and whether every connection needs the events list
 * (broadcastEvents), the event's subscribers need its state (broadcastState),
 * or the signed-in admins need the roster (broadcastMembers). `deletedEventId`
 * names an event whose stored game state should be removed.
 *
 * `claims` proves who made each registration: a private key per
 * `<eventId>:<playerId>`, given only to the device that registered (in its
 * `registered` reply) and needed to delete that registration unless signed in
 * as admin. It's stored apart from the game state, so it's never broadcast.
 *
 * Each event in the list carries `signups` (its number of players) and
 * `courts` (its number of courts), so event cards can show them without
 * loading every event's game state.
 */
export function handleMessage(input) {
  const { message, session, events, members = [], claims = {}, eventId, state, failures } = input;
  const result = {
    session,
    failures,
    events,
    members,
    claims,
    eventId,
    state,
    replies: [],
    broadcastEvents: false,
    broadcastState: false,
    broadcastMembers: false,
    deletedEventId: null,
  };

  let msg;
  try {
    msg = JSON.parse(message);
  } catch {
    return reply(result, error('Messages must be JSON.'));
  }

  const handler = HANDLERS[msg?.type];
  if (!handler) return reply(result, error('Unknown message.'));
  if (ADMIN_ONLY.has(msg.type) && !session.isOrganizer) {
    return reply(result, error('Only the admin can do that.'));
  }
  return countEventStats(handler(result, msg, input));
}

/**
 * Keeps the changed event's `signups` and `courts` in step with its state,
 * and, for an ended event, its podium (`results`) as results are corrected.
 */
function countEventStats(result) {
  if (!result.broadcastState || !result.eventId) return result;
  const event = findEvent(result.events, result.eventId);
  if (!event) return result;
  const signups = activePlayers(result.state).length;
  const waitlisted = waitlistCount(result.state);
  const courts = result.state.courts.length;
  const results = event.status === 'ended' ? { results: summarize(result.state) } : {};
  const unchanged =
    event.signups === signups &&
    (event.waitlisted ?? 0) === waitlisted &&
    event.courts === courts &&
    !results.results;
  if (unchanged) return result;
  return {
    ...result,
    events: result.events.map((e) =>
      e.id === event.id ? { ...e, signups, waitlisted, courts, ...results } : e
    ),
    broadcastEvents: true,
  };
}

const ADMIN_ONLY = new Set([
  'action',
  'createEvent',
  'updateEvent',
  'openRegistration',
  'closeRegistration',
  'backToRegistration',
  'finishEditing',
  'deleteEvent',
  'startEvent',
  'endEvent',
  'reopenEvent',
  'addMember',
  'updateMember',
  'deleteMember',
  'addPlayer',
]);

const HANDLERS = {
  auth: (result, msg, { pin, now }) => authenticate(result, msg.pin, pin, now),

  lock: (result) => {
    // A signed-out admin can't keep watching a draft.
    const event = findEvent(result.events, result.session.eventId);
    const session = {
      isOrganizer: false,
      eventId: canView(event, false) ? result.session.eventId : null,
    };
    return reply(
      { ...result, session },
      { type: 'auth', ok: false, reason: 'signed-out' },
      eventsFor(result.events, false)
    );
  },

  subscribe: (result, msg) => {
    const event = findEvent(result.events, msg.eventId);
    if (!canView(event, result.session.isOrganizer) || !result.state) {
      return reply(result, error("That event isn't available."));
    }
    return reply(
      { ...result, session: { ...result.session, eventId: msg.eventId } },
      { type: 'state', eventId: msg.eventId, state: result.state }
    );
  },

  action: (result, msg, { seed, weights }) => {
    const event = findEvent(result.events, msg.eventId);
    // Admins can correct a result, or hide Team-ups from the rankings, on any
    // ended event (Super Settings, Match Results).
    const correcting = ENDED_ACTIONS.includes(msg.action?.type) && event?.status === 'ended';
    if ((!isWritable(event) && !correcting) || !result.state) {
      return reply(result, error('This event has ended, so it can no longer be changed.'));
    }
    if (typeof msg.action?.type !== 'string') return reply(result, error('Missing action.'));
    if (isEditing(event) && !EDIT_ACTIONS.includes(msg.action.type)) {
      return reply(result, error('This event has ended: only results and levels can be corrected.'));
    }
    if (msg.action.type === 'PROMOTE_PLAYER' && isFull(result.state, event.capacity)) {
      return reply(result, error(`${fullMessage(result.state, event.capacity)} Free a spot first.`));
    }
    if (msg.action.type === 'ADD_PLAYER' && isFull(result.state, event.capacity)) {
      return reply(result, error(fullMessage(result.state, event.capacity)));
    }
    // The server always sets the matchmaking inputs; the browser can't.
    return applyAction(result, { ...msg.action, match: { seed, weights } });
  },

  // Visitors register themselves while the event is open for registration
  // or live (see joinEvent).
  register: (result, msg, input) => {
    const event = findEvent(result.events, msg.eventId);
    if (!takesRegistrations(event) || !result.state) {
      return reply(result, error('Registration isn’t open for this event.'));
    }
    return joinEvent(result, msg, input, event, { registered: true });
  },

  // Admins add players to any event that isn't over, the same way.
  addPlayer: (result, msg, input) => {
    const event = findEvent(result.events, msg.eventId);
    if (!isWritable(event) || !result.state) {
      return reply(result, error('This event has ended, so it can no longer be changed.'));
    }
    return joinEvent(result, msg, input, event, { registered: false });
  },

  // "Are you …?" suggestions while a visitor types their nickname. Only
  // nicknames and member / guest go out; the rest of the list stays private.
  lookupNickname: (result, msg) => {
    const query = String(msg.query ?? '').trim();
    const matches =
      query.length >= MIN_LOOKUP
        ? matchPeople(result.members, query).map(({ name, type }) => ({ name, type }))
        : [];
    return reply(result, { type: 'nicknameMatches', query, matches });
  },

  unregister: (result, msg, { seed, weights }) => {
    const claimKey = `${msg.eventId}:${msg.playerId}`;
    const isOwner = typeof msg.claim === 'string' && result.claims[claimKey] === msg.claim;
    const event = findEvent(result.events, msg.eventId);
    const allowed =
      takesRegistrations(event) ||
      (result.session.isOrganizer && (event?.status === 'draft' || isEditing(event)));
    if (!allowed || !result.state) {
      return reply(result, error('Registrations can only be changed while registration is open.'));
    }
    const check = canUnregister(result.state, msg.playerId, result.session.isOrganizer, isOwner);
    if (check.error) return reply(result, error(check.error));
    const { [claimKey]: _used, ...claims } = result.claims;
    return applyAction(
      { ...result, claims },
      { type: 'UNREGISTER_PLAYER', playerId: msg.playerId, match: { seed, weights } }
    );
  },

  createEvent: (result, msg, { now, newId }) => {
    const valid = validateDetails(msg.details);
    if (valid.error) return reply(result, error(valid.error));
    const courts = parseCourts(msg.details?.courts);
    if (Number.isNaN(courts)) {
      return reply(result, error(`Courts must be a whole number from ${MIN_COURTS} to ${MAX_COURTS}.`));
    }
    const { events } = createEvent(result.events, valid.details, { id: newId, now, courts });
    return reply(
      // New events start with their courts empty and wait for the admin to
      // start matches.
      {
        ...result,
        events,
        eventId: newId,
        state: newEventStateWithCourts(courts),
        broadcastEvents: true,
      },
      { type: 'created', eventId: newId }
    );
  },

  updateEvent: (result, msg) => {
    const valid = validateDetails(msg.details);
    if (valid.error) return reply(result, error(valid.error));
    return changeEvents(result, updateEvent(result.events, msg.eventId, valid.details));
  },

  openRegistration: (result, msg, { now }) =>
    changeEvents(result, openRegistration(result.events, msg.eventId, now)),
  closeRegistration: (result, msg) => changeEvents(result, closeRegistration(result.events, msg.eventId)),
  startEvent: (result, msg, { now }) => changeEvents(result, goLive(result.events, msg.eventId, now)),
  // Deleting an event removes it, its game state and its registration keys.
  deleteEvent: (result, msg) => {
    const change = deleteEvent(result.events, msg.eventId);
    if (change.error) return reply(result, error(change.error));
    const prefix = `${msg.eventId}:`;
    const claims = Object.fromEntries(
      Object.entries(result.claims).filter(([key]) => !key.startsWith(prefix))
    );
    return {
      ...result,
      events: change.events,
      claims,
      deletedEventId: msg.eventId,
      broadcastEvents: true,
    };
  },

  // Reopening an ended event only unlocks it for corrections; it stays ended.
  reopenEvent: (result, msg) => changeEvents(result, reopenForEdits(result.events, msg.eventId)),
  finishEditing: (result, msg) =>
    changeEvents(result, finishEditing(result.events, msg.eventId, result.state)),
  // Matches on court are called off and courts wait for Start matches again;
  // results so far are kept.
  backToRegistration: (result, msg) => {
    const back = changeEvents(result, backToRegistration(result.events, msg.eventId));
    if (back.events === result.events || !result.state) return back;
    return {
      ...back,
      state: { ...cancelMatches(result.state), playStarted: false },
      broadcastState: true,
    };
  },
  // Ending saves the final results with the event (see summarize).
  // Matches still on court are called off (see cancelMatches).
  endEvent: (result, msg, { now }) => {
    const ended = changeEvents(result, endEvent(result.events, msg.eventId, now, result.state));
    if (ended.events === result.events || !result.state) return ended;
    const state = cancelMatches(result.state);
    return state === result.state ? ended : { ...ended, state, broadcastState: true };
  },

  addMember: (result, msg, { now, newId }) =>
    changeMembers(result, addPerson(result.members, msg.details, msg.memberType, { id: newId, now })),
  updateMember: (result, msg, { now }) =>
    changeMembers(result, updatePerson(result.members, msg.memberId, msg.changes, now)),
  deleteMember: (result, msg) => changeMembers(result, deletePerson(result.members, msg.memberId)),
};

function changeMembers(result, change) {
  if (change.error) return reply(result, error(change.error));
  return { ...result, members: change.members, broadcastMembers: true };
}

/**
 * Puts someone in an event by nickname. A nickname on the members and guests
 * list joins as that person, with their saved skill level (and becomes active
 * again). A new nickname first gets a registerDetails reply asking for gender
 * and skill level; sent again with `details`, it joins the list as a guest.
 * Players are linked to their person (memberId) for overall rankings.
 */
function joinEvent(result, msg, { seed, weights, newId, newToken, now }, event, { registered }) {
  // A visitor signing up for a full event joins the waitlist; admins adding
  // players are told it's full and decide.
  const full = isFull(result.state, event.capacity);
  if (full && !registered) {
    return reply(result, error(fullMessage(result.state, event.capacity)));
  }
  const nickname = validateNickname(result.state, msg.nickname);
  if (nickname.error) return reply(result, error(nickname.error));

  let { members } = result;
  let person = findByName(members, nickname.name);
  if (!person) {
    if (!msg.details) {
      return reply(result, { type: 'registerDetails', eventId: msg.eventId, nickname: nickname.name });
    }
    const added = addPerson(
      members,
      { ...msg.details, name: nickname.name, skill: registeredSkill(msg.details.skill) },
      'guest',
      { id: newId, now }
    );
    if (added.error) return reply(result, error(added.error));
    ({ members, person } = added);
  } else if (!person.active) {
    members = updatePerson(members, person.id, { active: true }, now).members;
  }

  const player = {
    id: newId,
    name: person.name,
    skill: person.skill,
    registered,
    memberId: person.id,
    memberType: person.type,
    // Sign-up order sets the waitlist's priority.
    registeredAt: new Date(now).toISOString(),
    ...(full ? { waitlisted: true } : {}),
  };
  // Someone removed earlier comes back as the same player, record and all.
  const playerId = returningPlayer(result.state, player)?.id ?? newId;
  const next = {
    ...applyAction(result, { type: 'ADD_PLAYER', player, match: { seed, weights } }),
    members,
    broadcastMembers: members !== result.members,
  };
  if (!registered) return next;
  // The private key that lets this device delete its own registration.
  const claim = newToken ?? newId;
  const waitlist = full ? { waitlisted: true, waitlistPosition: waitlistCount(next.state) } : {};
  return reply(
    { ...next, claims: { ...result.claims, [`${msg.eventId}:${playerId}`]: claim } },
    {
      type: 'registered',
      eventId: msg.eventId,
      playerId,
      name: player.name,
      memberType: person.type,
      claim,
      ...waitlist,
    }
  );
}

function applyAction(result, action) {
  let next;
  try {
    next = tournamentReducer(result.state, action);
  } catch {
    next = result.state;
  }
  // The reducer returns the same state for actions it rejects. Send the
  // sender the current state so its screen matches the server's.
  return next === result.state
    ? reply(result, { type: 'state', eventId: result.eventId, state: result.state })
    : { ...result, state: next, broadcastState: true };
}

function changeEvents(result, change) {
  if (change.error) return reply(result, error(change.error));
  return { ...result, events: change.events, broadcastEvents: change.events !== result.events };
}

function authenticate(result, given, pin, now) {
  if (!pin) return reply(result, { type: 'auth', ok: false, reason: 'not-configured' });

  // A window that has ended starts again from zero.
  let failures = now - result.failures.since >= LOCKOUT_MS ? NO_FAILURES : result.failures;
  if (failures.count >= MAX_FAILURES) {
    return reply({ ...result, failures }, { type: 'auth', ok: false, reason: 'too-many-attempts' });
  }

  if (typeof given === 'string' && safeEqual(given, pin)) {
    // Signed in: the admin now also sees drafts and the roster.
    return reply(
      { ...result, failures, session: { ...result.session, isOrganizer: true } },
      { type: 'auth', ok: true },
      eventsFor(result.events, true),
      { type: 'members', members: result.members }
    );
  }

  failures = { count: failures.count + 1, since: failures.count === 0 ? now : failures.since };
  return reply(
    { ...result, failures, session: { ...result.session, isOrganizer: false } },
    { type: 'auth', ok: false, reason: 'wrong-passcode' }
  );
}

// Compares every character so the time taken doesn't reveal how much matched.
function safeEqual(a, b) {
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return diff === 0;
}

/** The events message for one connection, filtered for its role. */
export const eventsFor = (events, isOrganizer) => ({
  type: 'events',
  events: visibleEvents(events, isOrganizer),
});

const reply = (result, ...messages) => ({ ...result, replies: [...result.replies, ...messages] });

const error = (message) => ({ type: 'error', message });
