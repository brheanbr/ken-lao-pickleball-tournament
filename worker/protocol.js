import {
  cancelMatches,
  newEventStateWithCourts,
  returningPlayer,
  tournamentReducer,
} from '../src/state/tournamentReducer.js';
import { MAX_COURTS, MIN_COURTS, parseCourts } from '../src/utils/eventInfo.js';
import { rankingOf } from '../src/utils/leaderboard.js';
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
  eventsForSession,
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
  validateSubPasscode,
} from './events.js';
import { addPerson, deletePerson, findByName, updatePerson } from './members.js';
import { buildDashboard, buildMemberStats, buildRankings, DEFAULT_RANGE, RANGES } from './dashboard.js';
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
  'registerMany',
  'updateEvent',
]);

// Messages worked out from every event's game state.
const ALL_STATES_MESSAGES = new Set(['dashboard', 'rankings', 'memberStats']);
// The homepage's overall rankings: all time, the last 30 days or 7 days.
export const RANKINGS_RANGES = ['all', '30d', '7d'];

/** Whether a message needs every event's game state (Dashboard, rankings). */
export function wantsAllStates(message) {
  try {
    return ALL_STATES_MESSAGES.has(JSON.parse(message)?.type);
  } catch {
    return false;
  }
}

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
 * `subPasscodes` maps an event's id to its sub-organizer passcode, set by
 * the organizer or owner. Signing in with one makes a sub-organizer
 * (`session.subEventId`), who can only see and run that event, and only until
 * it ends: ending or deleting the event removes the passcode, and
 * `signOutSubs` ({ eventId, reason }) tells the room to sign out everyone
 * using it. Only full admins get the passcodes (`broadcastSubPasscodes`).
 *
 * `ownerList` is the owner's private list of member ids for registering
 * several people at once (see registerMany). Only a session signed in with
 * the owner passcode (`isOwner`) can see or change it; `broadcastOwnerList`
 * says the owner's connections need it again.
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
  const {
    message,
    session,
    events,
    members = [],
    claims = {},
    ownerList = [],
    subPasscodes = {},
    eventId,
    state,
    failures,
  } = input;
  const result = {
    session,
    failures,
    events,
    members,
    claims,
    ownerList,
    subPasscodes,
    eventId,
    state,
    replies: [],
    broadcastEvents: false,
    broadcastState: false,
    broadcastMembers: false,
    broadcastOwnerList: false,
    broadcastSubPasscodes: false,
    signOutSubs: null,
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
  if (OWNER_ONLY.has(msg.type) && !session.isOwner) {
    return reply(result, error('Only the owner can do that.'));
  }
  if (session.subEventId) {
    const refused = subOrganizerRefusal(events, session.subEventId, msg);
    if (refused) return reply(result, error(refused));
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
  const results = event.status === 'ended' ? { results: summarize(result.state, rankingOf(event)) } : {};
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
  'setSubPasscode',
  'dashboard',
  'memberStats',
]);

// Only for the app's owner, signed in with the owner passcode.
const OWNER_ONLY = new Set(['setOwnerList', 'registerMany']);

// Changes the owner can later see who made (match history badges).
const BY_HAND = ['CHANGE_MATCHUP', 'EDIT_RESULT'];

/** How someone is signed in: owner, sub-organizer or organizer. */
const roleOf = (session) =>
  session.isOwner ? 'owner' : session.subEventId ? 'sub-organizer' : 'organizer';

// What a sub-organizer can do: run their one event, from registration until
// it's ended. Not ending or resetting it, its details, other events, the
// roster or the passcodes.
const SUB_ORGANIZER = new Set([
  'auth',
  'lock',
  'subscribe',
  'lookupNickname',
  'action',
  'register',
  'addPlayer',
  'unregister',
  'openRegistration',
  'closeRegistration',
  'startEvent',
  'backToRegistration',
]);
// Signing in and out, and suggestions, aren't about an event.
const NO_EVENT = new Set(['auth', 'lock', 'lookupNickname']);

/** Why a sub-organizer can't send this message, if they can't. */
function subOrganizerRefusal(events, subEventId, msg) {
  if (msg.type === 'auth' || msg.type === 'lock') return null;
  const event = findEvent(events, subEventId);
  if (!event || event.status === 'ended') {
    return 'That event is over, so the sub-organizer passcode no longer works.';
  }
  // Wiping the whole event is the main organizer's call, like ending it.
  if (!SUB_ORGANIZER.has(msg.type) || msg.action?.type === 'RESET_EVENT') {
    return 'Only the main organizer can do that.';
  }
  if (!NO_EVENT.has(msg.type) && msg.eventId !== subEventId) {
    return 'You can only run the event you were given a passcode for.';
  }
  return null;
}

const HANDLERS = {
  auth: (result, msg, { pin, ownerPin, now }) => authenticate(result, msg.pin, { pin, ownerPin }, now),

  lock: (result) => {
    const session = viewerSession(result.events, result.session);
    return reply(
      { ...result, session },
      { type: 'auth', ok: false, reason: 'signed-out' },
      eventsFor(result.events, session)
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

  action: (result, msg, { seed, weights, now }) => {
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
    // The server always sets the matchmaking inputs; the browser can't. New
    // players (added, or moved in from the waitlist) start On Hold. Changes
    // made by hand record who made them, from how the sender signed in, and when.
    const hold = ['ADD_PLAYER', 'PROMOTE_PLAYER'].includes(msg.action.type) ? { hold: true } : {};
    const by = BY_HAND.includes(msg.action.type)
      ? { by: roleOf(result.session), at: new Date(now).toISOString() }
      : {};
    return applyAction(result, { ...msg.action, ...hold, ...by, match: { seed, weights } });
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

  // The owner's private list: member ids, in the owner's order. Unknown and
  // repeated ids are dropped.
  setOwnerList: (result, msg) => {
    const known = new Set(result.members.map((m) => m.id));
    const ids = Array.isArray(msg.memberIds) ? msg.memberIds : [];
    const ownerList = [...new Set(ids.filter((id) => known.has(id)))];
    return reply({ ...result, ownerList, broadcastOwnerList: true }, { type: 'ownerList', memberIds: ownerList });
  },

  // The owner registers several people from their list at once, in order.
  // Like any new player they start On Hold; once the event is full the rest
  // join the waitlist. Anyone already in the event, or no longer on the
  // roster, is skipped.
  registerMany: (result, msg, input) => {
    const event = findEvent(result.events, msg.eventId);
    if (!isWritable(event) || !result.state) {
      return reply(result, error('This event has ended, so it can no longer be changed.'));
    }
    const ids = Array.isArray(msg.memberIds) ? [...new Set(msg.memberIds)] : [];
    const summary = { added: [], waitlisted: [], skipped: [] };
    let next = result;
    for (const id of ids) {
      const person = next.members.find((m) => m.id === id);
      if (!person) continue;
      const taken = validateNickname(next.state, person.name);
      if (taken.error) {
        summary.skipped.push({ name: person.name, reason: 'Already in' });
        continue;
      }
      const joined = addToEvent(next, person, event, {
        id: input.makeId(),
        now: input.now,
        seed: input.seed,
        weights: input.weights,
        registered: false,
      });
      next = joined.result;
      summary[joined.waitlisted ? 'waitlisted' : 'added'].push(person.name);
    }
    return reply(next, { type: 'registeredMany', eventId: msg.eventId, ...summary });
  },

  // The organizers' Dashboard, worked out from every event's game state
  // (`allStates`, loaded by the room for this message only).
  dashboard: (result, msg, { allStates = {}, now }) => {
    const range = Object.hasOwn(RANGES, msg.range) ? msg.range : DEFAULT_RANGE;
    const data = buildDashboard({ events: result.events, states: allStates, members: result.members, now, range });
    return reply(result, { type: 'dashboard', range, data });
  },

  // Members & Guests' totals (games, events, last played), for admins.
  memberStats: (result, msg, { allStates = {}, now }) =>
    reply(result, {
      type: 'memberStats',
      stats: buildMemberStats({ events: result.events, states: allStates, members: result.members, now }),
    }),

  // The homepage's overall rankings, for anyone (see buildRankings).
  rankings: (result, msg, { allStates = {}, now }) => {
    const range = RANKINGS_RANGES.includes(msg.range) ? msg.range : 'all';
    const data = buildRankings({ events: result.events, states: allStates, members: result.members, now, range });
    return reply(result, { type: 'rankings', range, data });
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

  // A new ranking rule or minimum on an ended event re-ranks its podium.
  updateEvent: (result, msg) => {
    const valid = validateDetails(msg.details);
    if (valid.error) return reply(result, error(valid.error));
    const changed = changeEvents(result, updateEvent(result.events, msg.eventId, valid.details));
    const before = findEvent(result.events, msg.eventId);
    const after = findEvent(changed.events, msg.eventId);
    const reranked =
      after?.status === 'ended' &&
      result.state &&
      JSON.stringify(rankingOf(before)) !== JSON.stringify(rankingOf(after));
    if (!reranked) return changed;
    const results = summarize(result.state, rankingOf(after));
    return {
      ...changed,
      events: changed.events.map((e) => (e.id === after.id ? { ...e, results } : e)),
      broadcastEvents: true,
    };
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
    return dropSubPasscode(
      {
        ...result,
        events: change.events,
        claims,
        deletedEventId: msg.eventId,
        broadcastEvents: true,
      },
      msg.eventId
    );
  },

  // The organizer or owner gives an event a sub-organizer passcode, changes
  // it or (with no passcode) removes it, while the event isn't over. Anyone
  // signed in with the old one is signed out.
  setSubPasscode: (result, msg, { pin, ownerPin }) => {
    const event = findEvent(result.events, msg.eventId);
    if (!event || event.status === 'ended') {
      return reply(result, error('Sub-organizers can only be added to an event that isn’t over.'));
    }
    const { [event.id]: old, ...others } = result.subPasscodes;
    let subPasscodes = others;
    if (msg.passcode) {
      const valid = validateSubPasscode(msg.passcode, {
        eventId: event.id,
        pin,
        ownerPin,
        subPasscodes: result.subPasscodes,
      });
      if (valid.error) return reply(result, error(valid.error));
      if (valid.passcode === old) return result;
      subPasscodes = { ...others, [event.id]: valid.passcode };
    } else if (old === undefined) {
      return result;
    }
    return {
      ...result,
      subPasscodes,
      broadcastSubPasscodes: true,
      signOutSubs: old === undefined ? null : { eventId: event.id, reason: 'passcode-changed' },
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
  // Its sub-organizer passcode stops working (see dropSubPasscode).
  endEvent: (result, msg, { now }) => {
    let ended = changeEvents(result, endEvent(result.events, msg.eventId, now, result.state));
    if (ended.events === result.events) return ended;
    ended = dropSubPasscode(ended, msg.eventId);
    if (!result.state) return ended;
    const state = cancelMatches(result.state);
    return state === result.state ? ended : { ...ended, state, broadcastState: true };
  },

  addMember: (result, msg, { now, newId }) =>
    changeMembers(result, addPerson(result.members, msg.details, msg.memberType, { id: newId, now })),
  updateMember: (result, msg, { now }) =>
    changeMembers(result, updatePerson(result.members, msg.memberId, msg.changes, now)),
  deleteMember: (result, msg) => {
    const changed = changeMembers(result, deletePerson(result.members, msg.memberId));
    if (changed.members === result.members || !result.ownerList.includes(msg.memberId)) return changed;
    // Someone deleted from the roster leaves the owner's list too.
    return {
      ...changed,
      ownerList: result.ownerList.filter((id) => id !== msg.memberId),
      broadcastOwnerList: true,
    };
  },
};

/**
 * An event that's over (ended or deleted) loses its sub-organizer passcode,
 * and everyone signed in with it is signed out.
 */
function dropSubPasscode(result, eventId) {
  const signOutSubs = { eventId, reason: 'event-ended' };
  if (!(eventId in result.subPasscodes)) return { ...result, signOutSubs };
  const { [eventId]: _old, ...subPasscodes } = result.subPasscodes;
  return { ...result, subPasscodes, broadcastSubPasscodes: true, signOutSubs };
}

/** A session signed out: a viewer, who can't keep watching a draft. */
export function viewerSession(events, session) {
  const event = findEvent(events, session.eventId);
  return {
    isOrganizer: false,
    isOwner: false,
    subEventId: null,
    eventId: canView(event, false) ? session.eventId : null,
  };
}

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
  }

  const joined = addToEvent({ ...result, members }, person, event, {
    id: newId,
    now,
    seed,
    weights,
    registered,
  });
  const next = { ...joined.result, broadcastMembers: joined.result.members !== result.members };
  const { playerId, player } = joined;
  if (!registered) return next;
  // The private key that lets this device delete its own registration.
  const claim = newToken ?? newId;
  const waitlist = joined.waitlisted ? { waitlisted: true, waitlistPosition: waitlistCount(next.state) } : {};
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

/**
 * Puts a person from the roster in an event: as a new player linked to them,
 * or, if they were removed earlier, as that same player, record and all.
 * They start On Hold, or on the waitlist once the event is full. A person
 * marked inactive becomes active again.
 *
 * Returns the new result, the player's id, and whether they were waitlisted.
 */
function addToEvent(result, person, event, { id, now, seed, weights, registered }) {
  const full = isFull(result.state, event.capacity);
  const members = person.active
    ? result.members
    : updatePerson(result.members, person.id, { active: true }, now).members;
  const player = {
    id,
    name: person.name,
    skill: person.skill,
    registered,
    memberId: person.id,
    memberType: person.type,
    // Sign-up order sets the waitlist's priority.
    registeredAt: new Date(now).toISOString(),
    ...(full ? { waitlisted: true } : {}),
  };
  const playerId = returningPlayer(result.state, player)?.id ?? id;
  const next = {
    // Everyone who signs up or is added starts On Hold; the organizer puts
    // them in the queue.
    ...applyAction(result, { type: 'ADD_PLAYER', player, hold: true, match: { seed, weights } }),
    members,
    broadcastMembers: result.broadcastMembers || members !== result.members,
  };
  return { result: next, playerId, player, waitlisted: full };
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

/**
 * Signs in with a passcode: the organizer passcode (`pin`) makes an admin;
 * the owner passcode (`ownerPin`) makes an admin who is also the owner, with
 * their private list; an event's sub-organizer passcode makes an admin of
 * that one event only (`subEventId`), while it isn't over.
 */
function authenticate(result, given, { pin, ownerPin }, now) {
  const hasSubs = Object.keys(result.subPasscodes).length > 0;
  if (!pin && !ownerPin && !hasSubs) {
    return reply(result, { type: 'auth', ok: false, reason: 'not-configured' });
  }

  // A window that has ended starts again from zero.
  let failures = now - result.failures.since >= LOCKOUT_MS ? NO_FAILURES : result.failures;
  if (failures.count >= MAX_FAILURES) {
    return reply({ ...result, failures }, { type: 'auth', ok: false, reason: 'too-many-attempts' });
  }

  const matches = (code) => typeof given === 'string' && Boolean(code) && safeEqual(given, code);
  const isOwner = matches(ownerPin);
  if (isOwner || matches(pin)) {
    // Signed in: the admin now also sees drafts, the roster and the
    // sub-organizer passcodes.
    const session = { ...result.session, isOrganizer: true, isOwner, subEventId: null };
    const signedIn = reply(
      { ...result, failures, session },
      { type: 'auth', ok: true, owner: isOwner },
      eventsFor(result.events, session),
      { type: 'members', members: result.members },
      { type: 'subPasscodes', passcodes: result.subPasscodes }
    );
    return isOwner ? reply(signedIn, { type: 'ownerList', memberIds: result.ownerList }) : signedIn;
  }

  const subEventId = Object.keys(result.subPasscodes).find((id) => {
    const event = findEvent(result.events, id);
    return event && event.status !== 'ended' && matches(result.subPasscodes[id]);
  });
  if (subEventId) {
    // A sub-organizer sees only their event, and needs the roster to add players.
    const session = { ...result.session, isOrganizer: true, isOwner: false, subEventId };
    return reply(
      { ...result, failures, session },
      { type: 'auth', ok: true, owner: false, eventId: subEventId },
      eventsFor(result.events, session),
      { type: 'members', members: result.members }
    );
  }

  failures = { count: failures.count + 1, since: failures.count === 0 ? now : failures.since };
  return reply(
    { ...result, failures, session: viewerSession(result.events, result.session) },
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
export const eventsFor = (events, session) => ({
  type: 'events',
  events: eventsForSession(events, session),
});

const reply = (result, ...messages) => ({ ...result, replies: [...result.replies, ...messages] });

const error = (message) => ({ type: 'error', message });
