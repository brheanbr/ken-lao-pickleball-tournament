import { describe, it, expect } from 'vitest';
import { initialState, newEventState, waitlistOf } from '../src/state/tournamentReducer.js';
import {
  handleMessage,
  LOCKOUT_MS,
  MAX_FAILURES,
  NO_FAILURES,
  parseWeights,
  targetEventId,
  wantsAllStates,
} from './protocol.js';

const PIN = 'secret-123';
const OWNER_PIN = 'owner-456';
const DETAILS = { name: 'Friday Open Play', location: 'Court 5', startsAt: '2026-10-30T18:00', capacity: 6 };
const VIEWER = { isOrganizer: false, eventId: null };
const ADMIN = { isOrganizer: true, eventId: null };

const event = (id, status, extra = {}) => ({ id, ...DETAILS, status, ...extra });

function send(message, overrides = {}) {
  return handleMessage({
    message: JSON.stringify(message),
    session: VIEWER,
    events: [],
    eventId: message.eventId ?? null,
    state: null,
    pin: PIN,
    ownerPin: OWNER_PIN,
    now: 1_000_000,
    failures: NO_FAILURES,
    seed: 1,
    weights: [80, 10, 10],
    newId: 'new-id',
    makeId: idMaker(),
    ...overrides,
  });
}

// New ids for registerMany: id-1, id-2, …
function idMaker() {
  let n = 0;
  return () => `id-${(n += 1)}`;
}

const addPlayer = (id, name = `P${id}`) => ({
  type: 'ADD_PLAYER',
  player: { id, name, skill: 'Beginner' },
});

/** A game state with `count` players, built through the protocol as the admin. */
// Adds players, who start On Hold, then puts them all in the queue.
function stateWith(count, events = [event('e', 'live')]) {
  let state = initialState;
  for (let i = 1; i <= count; i++) {
    state = send(
      { type: 'action', eventId: 'e', action: addPlayer(String(i)) },
      { session: ADMIN, events, state }
    ).state;
  }
  return send({ type: 'action', eventId: 'e', action: { type: 'RETURN_ALL' } }, { session: ADMIN, events, state }).state;
}

describe('signing in', () => {
  it('unlocks the admin with the right passcode and sends them every event and the roster', () => {
    const events = [event('d', 'draft'), event('l', 'live')];
    const result = send({ type: 'auth', pin: PIN }, { events });
    expect(result.session.isOrganizer).toBe(true);
    expect(result.session.isOwner).toBe(false);
    expect(result.replies).toEqual([
      { type: 'auth', ok: true, owner: false },
      { type: 'events', events },
      { type: 'members', members: [] },
      { type: 'subPasscodes', passcodes: {} },
    ]);
  });

  it('signs the owner in as an admin who also gets their private list', () => {
    const result = send({ type: 'auth', pin: OWNER_PIN }, { ownerList: ['m1'] });
    expect(result.session).toMatchObject({ isOrganizer: true, isOwner: true });
    expect(result.replies[0]).toEqual({ type: 'auth', ok: true, owner: true });
    expect(result.replies).toContainEqual({ type: 'ownerList', memberIds: ['m1'] });
  });

  it('has no owner login when no owner passcode is set', () => {
    const result = send({ type: 'auth', pin: OWNER_PIN }, { ownerPin: undefined });
    expect(result.session.isOrganizer).toBe(false);
  });

  it('rejects a wrong passcode and counts the failure', () => {
    const result = send({ type: 'auth', pin: 'guess' });
    expect(result.session.isOrganizer).toBe(false);
    expect(result.replies[0]).toMatchObject({ ok: false, reason: 'wrong-passcode' });
    expect(result.failures.count).toBe(1);
  });

  it('refuses everyone when no passcode is configured', () => {
    const result = send({ type: 'auth', pin: '' }, { pin: undefined, ownerPin: undefined });
    expect(result.replies[0]).toMatchObject({ ok: false, reason: 'not-configured' });
  });

  it('locks out passcode attempts after too many failures, then recovers', () => {
    let failures = NO_FAILURES;
    for (let i = 0; i < MAX_FAILURES; i++) {
      failures = send({ type: 'auth', pin: 'guess' }, { failures }).failures;
    }
    const locked = send({ type: 'auth', pin: PIN }, { failures, now: 1_000_000 + 1_000 });
    expect(locked.replies[0].reason).toBe('too-many-attempts');
    const later = send({ type: 'auth', pin: PIN }, { failures, now: 1_000_000 + LOCKOUT_MS });
    expect(later.session.isOrganizer).toBe(true);
  });

  it('signing out hides drafts and leaves a draft being watched', () => {
    const events = [event('d', 'draft'), event('l', 'live')];
    const result = send({ type: 'lock' }, { events, session: { isOrganizer: true, eventId: 'd' } });
    expect(result.session).toEqual({ isOrganizer: false, isOwner: false, subEventId: null, eventId: null });
    expect(result.replies[1]).toEqual({ type: 'events', events: [events[1]] });
  });
});

describe('events', () => {
  it('lets the admin create a draft: no players, empty courts, matches not started', () => {
    const result = send({ type: 'createEvent', details: { ...DETAILS, courts: 3 } }, { session: ADMIN });
    expect(result.events[0]).toMatchObject({ id: 'new-id', status: 'draft', name: 'Friday Open Play', courts: 3 });
    expect(result.state).toMatchObject({ players: {}, queue: [], playStarted: false });
    expect(result.state.courts.map((c) => [c.id, c.playerIds])).toEqual([[1, null], [2, null], [3, null]]);
    expect(result.broadcastEvents).toBe(true);
    expect(result.replies).toEqual([{ type: 'created', eventId: 'new-id' }]);
  });

  it('starts a new event with 2 courts unless told otherwise, and checks the number', () => {
    expect(send({ type: 'createEvent', details: DETAILS }, { session: ADMIN }).state.courts).toHaveLength(2);
    for (const courts of [0, 31, 2.5, 'x']) {
      const result = send({ type: 'createEvent', details: { ...DETAILS, courts } }, { session: ADMIN });
      expect(result.replies[0].message).toMatch(/Courts must be a whole number from 1 to 30/);
    }
  });

  it('keeps the event’s court count up to date', () => {
    const events = [event('d', 'draft', { courts: 2, signups: 0 })];
    const result = send(
      { type: 'action', eventId: 'd', action: { type: 'ADD_COURT' } },
      { session: ADMIN, events, state: newEventState }
    );
    expect(result.events[0].courts).toBe(1);
    expect(result.broadcastEvents).toBe(true);
  });

  it('rejects invalid details', () => {
    const result = send({ type: 'createEvent', details: { ...DETAILS, name: '' } }, { session: ADMIN });
    expect(result.events).toEqual([]);
    expect(result.replies[0].type).toBe('error');
  });

  it('only lets the admin manage events', () => {
    for (const type of [
      'createEvent',
      'updateEvent',
      'openRegistration',
      'closeRegistration',
      'startEvent',
      'endEvent',
      'reopenEvent',
      'backToRegistration',
      'finishEditing',
      'deleteEvent',
    ]) {
      const result = send({ type, eventId: 'd', details: DETAILS }, { events: [event('d', 'draft')] });
      expect(result.replies[0]).toEqual({ type: 'error', message: 'Only the admin can do that.' });
    }
  });

  it('edits, starts and ends an event', () => {
    let events = [event('d', 'draft')];
    events = send({ type: 'updateEvent', eventId: 'd', details: { ...DETAILS, name: 'Renamed' } }, { session: ADMIN, events }).events;
    expect(events[0].name).toBe('Renamed');
    events = send({ type: 'startEvent', eventId: 'd' }, { session: ADMIN, events }).events;
    expect(events[0].status).toBe('live');
    events = send({ type: 'endEvent', eventId: 'd' }, { session: ADMIN, events, state: stateWith(4) }).events;
    expect(events[0].status).toBe('ended');
    expect(events[0].results).toMatchObject({ players: 4, matches: 0, podium: [] });
  });

  it('cancels matches still on court when the event ends', () => {
    const events = [event('e', 'live')];
    let state = stateWith(5, events);
    state = send(
      { type: 'action', eventId: 'e', action: { type: 'START_MATCH', courtId: 1, startedAt: 'x' } },
      { session: ADMIN, events, state }
    ).state;
    expect(state.courts[0].status).toBe('playing');
    const result = send({ type: 'endEvent', eventId: 'e' }, { session: ADMIN, events, state });
    expect(result.events[0].status).toBe('ended');
    expect(result.state.courts.every((c) => c.playerIds === null)).toBe(true);
    expect(result.state.matchHistory).toEqual([]);
    expect(result.broadcastState).toBe(true);
  });

  it('keeps to one live event', () => {
    const events = [event('a', 'live'), event('b', 'draft')];
    const result = send({ type: 'startEvent', eventId: 'b' }, { session: ADMIN, events });
    expect(result.events).toBe(events);
    expect(result.replies[0].message).toMatch(/End “Friday Open Play” first/);
  });

  it("doesn't let viewers open a draft", () => {
    const result = send(
      { type: 'subscribe', eventId: 'd' },
      { events: [event('d', 'draft')], state: initialState }
    );
    expect(result.session.eventId).toBeNull();
    expect(result.replies[0].type).toBe('error');
  });

  it('sends the game state when someone opens an event they can see', () => {
    const result = send({ type: 'subscribe', eventId: 'l' }, { events: [event('l', 'live')], state: initialState });
    expect(result.session.eventId).toBe('l');
    expect(result.replies).toEqual([{ type: 'state', eventId: 'l', state: initialState }]);
  });

  it('finds which event a message needs', () => {
    expect(targetEventId(JSON.stringify({ type: 'action', eventId: 'e' }))).toBe('e');
    expect(targetEventId(JSON.stringify({ type: 'endEvent', eventId: 'e' }))).toBe('e');
    expect(targetEventId(JSON.stringify({ type: 'startEvent', eventId: 'e' }))).toBeNull();
    expect(wantsAllStates(JSON.stringify({ type: 'dashboard' }))).toBe(true);
    expect(wantsAllStates(JSON.stringify({ type: 'action' }))).toBe(false);
    expect(wantsAllStates('not json')).toBe(false);
    expect(targetEventId('not json')).toBeNull();
  });
});

describe('admin changes to an event', () => {
  it('applies them and tells the subscribers', () => {
    const result = send(
      { type: 'action', eventId: 'e', action: addPlayer('1') },
      { session: ADMIN, events: [event('e', 'live')], state: initialState }
    );
    expect(result.state.players['1'].name).toBe('P1');
    expect(result.broadcastState).toBe(true);
  });

  it('rejects changes from viewers and to ended events', () => {
    const viewer = send(
      { type: 'action', eventId: 'e', action: addPlayer('1') },
      { events: [event('e', 'live')], state: initialState }
    );
    expect(viewer.state).toBe(initialState);
    const ended = send(
      { type: 'action', eventId: 'e', action: addPlayer('1') },
      { session: ADMIN, events: [event('e', 'ended')], state: initialState }
    );
    expect(ended.state).toBe(initialState);
    expect(ended.replies[0].message).toMatch(/ended/);
  });

  it('stops adding players at capacity', () => {
    const events = [event('e', 'live', { capacity: 4 })];
    const state = stateWith(4, events);
    const result = send(
      { type: 'action', eventId: 'e', action: addPlayer('5') },
      { session: ADMIN, events, state }
    );
    expect(result.state).toBe(state);
    expect(result.replies[0].message).toBe('Event is full (4/4).');
  });

  it('makes matchups with the server seed and weights, ignoring any from the browser', () => {
    const events = [event('e', 'live')];
    let state = initialState;
    const fromBrowser = { match: { seed: 7, weights: [1, 0, 0] } };
    for (const id of ['1', '2', '3', '4']) {
      state = send(
        { type: 'action', eventId: 'e', action: { ...addPlayer(id), ...fromBrowser } },
        { session: ADMIN, events, state, weights: [0, 0, 1] }
      ).state;
    }
    state = send(
      { type: 'action', eventId: 'e', action: { type: 'RETURN_ALL', ...fromBrowser } },
      { session: ADMIN, events, state, weights: [0, 0, 1] }
    ).state;
    expect(state.courts[0].matchedBy).toBe('fresh');
  });
});

describe('registration', () => {
  const events = [event('e', 'live')];

  it('lets anyone register a new nickname on a live event, joining as a guest', () => {
    const result = send(
      { type: 'register', eventId: 'e', nickname: ' Gwen ', details: { gender: 'Female', skill: 'Advanced' } },
      { events, state: initialState }
    );
    expect(result.state.players['new-id']).toMatchObject({
      name: 'Gwen',
      skill: 'Advanced',
      registered: true,
    });
    expect(result.broadcastState).toBe(true);
    expect(result.replies).toEqual([
      { type: 'registered', eventId: 'e', playerId: 'new-id', name: 'Gwen', memberType: 'guest', claim: 'new-id' },
    ]);
    // The key that proves who registered is kept apart from the shared state.
    expect(result.claims).toEqual({ 'e:new-id': 'new-id' });
    expect(JSON.stringify(result.state)).not.toContain('claim');
  });

  it('uses Intermediate when no valid skill level is given', () => {
    for (const skill of [undefined, 'Pro']) {
      const result = send(
        { type: 'register', eventId: 'e', nickname: 'Gwen', details: { gender: 'Female', skill } },
        { events, state: initialState }
      );
      expect(result.state.players['new-id'].skill).toBe('Intermediate');
    }
  });

  it('turns away duplicate nicknames, a full event, and drafts and ended events', () => {
    const state = stateWith(2);
    expect(send({ type: 'register', eventId: 'e', nickname: 'p1' }, { events, state }).replies[0].message).toMatch(
      /already registered/
    );
    // A full event puts visitors on the waitlist instead (see the waitlist tests).
    const full = stateWith(6);
    const waitlisted = send(
      { type: 'register', eventId: 'e', nickname: 'Gwen', details: { gender: 'Female', skill: 'Beginner' } },
      { events, state: full }
    );
    expect(waitlisted.state.players['new-id'].waitlisted).toBe(true);
    for (const status of ['draft', 'ended']) {
      const result = send(
        { type: 'register', eventId: 'e', nickname: 'Gwen' },
        { events: [event('e', status)], state: initialState }
      );
      expect(result.state).toBe(initialState);
      expect(result.replies[0].message).toMatch(/Registration isn’t open/);
    }
  });

  it('takes registrations while an event is open for registration, and counts them on the event', () => {
    const result = send(
      { type: 'register', eventId: 'o', nickname: 'Gwen', details: { gender: 'Female', skill: 'Beginner' } },
      { events: [event('o', 'open')], state: newEventState }
    );
    expect(result.state.players['new-id']).toMatchObject({ name: 'Gwen', registered: true });
    // New sign-ups start On Hold, for the organizer to put in the queue.
    expect(result.state.onHold).toEqual(['new-id']);
    expect(result.state.queue).toEqual([]);
    expect(result.events[0].signups).toBe(1);
    expect(result.broadcastEvents).toBe(true);

    const gone = send(
      { type: 'unregister', eventId: 'o', playerId: 'new-id', claim: 'new-id' },
      { events: result.events, state: result.state, claims: result.claims }
    );
    expect(gone.state.players).toEqual({});
    expect(gone.events[0].signups).toBe(0);
  });

  const details = { gender: 'Other', skill: 'Beginner' };

  it('lets visitors delete their own registration, with the key they were given', () => {
    const joined = send(
      { type: 'register', eventId: 'e', nickname: 'Gwen', details },
      { events, state: initialState, newToken: 'secret' }
    );
    const { state, claims } = joined;
    expect(state.players['new-id']).toBeTruthy();

    // Someone else can't, with no key or the wrong one.
    for (const claim of [undefined, 'guess']) {
      const stranger = send({ type: 'unregister', eventId: 'e', playerId: 'new-id', claim }, { events, state, claims });
      expect(stranger.state).toBe(state);
      expect(stranger.replies[0].message).toMatch(/only delete your own/);
    }

    const own = send({ type: 'unregister', eventId: 'e', playerId: 'new-id', claim: 'secret' }, { events, state, claims });
    expect(own.state.players['new-id']).toBeUndefined();
    expect(own.claims).toEqual({});
  });

  it('keeps a full event deletable before matches start, since nobody is on court', () => {
    let state = { ...initialState, playStarted: false };
    let claims = {};
    for (const nickname of ['A', 'B', 'C', 'D', 'E', 'F']) {
      ({ state, claims } = send(
        { type: 'register', eventId: 'e', nickname, details },
        { events, state, claims, newId: nickname, newToken: `key-${nickname}` }
      ));
    }
    expect(Object.keys(state.players)).toHaveLength(6);
    expect(state.courts.every((c) => c.playerIds === null)).toBe(true);
    state = send({ type: 'unregister', eventId: 'e', playerId: 'A', claim: 'key-A' }, { events, state, claims }).state;
    expect(state.players.A).toBeUndefined();
  });

  it('leaves players the admin added to the admin', () => {
    // 1–4 are on court; 5 waits.
    const state = stateWith(5);
    const viewer = send({ type: 'unregister', eventId: 'e', playerId: '5' }, { events, state });
    expect(viewer.state).toBe(state);
    expect(viewer.replies[0].message).toMatch(/admin/);
    const admin = send({ type: 'unregister', eventId: 'e', playerId: '5' }, { events, state, session: ADMIN });
    expect(admin.state.players['5']).toBeUndefined();
  });
});

describe('members and guests', () => {
  const ANA = { name: 'Ana Reyes', gender: 'Female', skill: 'Advanced' };

  it('lets only admins add or change people', () => {
    for (const msg of [
      { type: 'addMember', details: ANA, memberType: 'member' },
      { type: 'updateMember', memberId: 'a', changes: { active: false } },
      { type: 'deleteMember', memberId: 'a' },
    ]) {
      const result = send(msg);
      expect(result.replies[0].message).toMatch(/Only the admin/);
      expect(result.broadcastMembers).toBe(false);
    }
  });

  it('adds and updates people, telling the admins', () => {
    let result = send({ type: 'addMember', details: ANA, memberType: 'guest' }, { session: ADMIN });
    expect(result.broadcastMembers).toBe(true);
    expect(result.members[0]).toMatchObject({ id: 'new-id', name: 'Ana Reyes', type: 'guest', active: true });

    result = send(
      { type: 'updateMember', memberId: 'new-id', changes: { type: 'member' } },
      { session: ADMIN, members: result.members }
    );
    expect(result.members[0].type).toBe('member');
  });

  it('reports a problem to the admin without changing the list', () => {
    const members = send({ type: 'addMember', details: ANA, memberType: 'member' }, { session: ADMIN }).members;
    const result = send({ type: 'addMember', details: ANA, memberType: 'guest' }, { session: ADMIN, members });
    expect(result.members).toBe(members);
    expect(result.broadcastMembers).toBe(false);
    expect(result.replies[0].message).toMatch(/already on the list/);
  });

  it('deletes a guest and tells the admins', () => {
    const members = [{ id: 'g', ...ANA, type: 'guest', active: true }];
    const result = send({ type: 'deleteMember', memberId: 'g' }, { session: ADMIN, members });
    expect(result.members).toEqual([]);
    expect(result.broadcastMembers).toBe(true);
  });

  it('sends the list to admins when they sign in, never to viewers', () => {
    const members = [{ id: 'a', ...ANA, type: 'member', active: true }];
    const admin = send({ type: 'auth', pin: PIN }, { members });
    expect(admin.replies).toContainEqual({ type: 'members', members });
    const wrong = send({ type: 'auth', pin: 'nope' }, { members });
    expect(wrong.replies.some((r) => r.type === 'members')).toBe(false);
  });
});

describe('registering against the members and guests list', () => {
  const live = [event('e', 'live')];
  const ANA = { id: 'ana', name: 'Ana Reyes', gender: 'Female', skill: 'Advanced', type: 'member', active: true };
  const register = (msg, members = [ANA]) =>
    send({ type: 'register', eventId: 'e', ...msg }, { events: live, state: initialState, members });

  it('registers a listed nickname as that person, with their skill level', () => {
    const result = register({ nickname: 'ana reyes', details: { skill: 'Beginner' } });
    expect(Object.values(result.state.players)[0]).toMatchObject({
      name: 'Ana Reyes',
      skill: 'Advanced',
      memberId: 'ana',
      registered: true,
    });
    expect(result.replies).toContainEqual(expect.objectContaining({ type: 'registered', memberType: 'member' }));
    expect(result.broadcastMembers).toBe(false);
  });

  it('makes an inactive person active again', () => {
    const result = register({ nickname: 'Ana Reyes' }, [{ ...ANA, active: false }]);
    expect(result.members[0].active).toBe(true);
    expect(result.broadcastMembers).toBe(true);
  });

  it('asks a new nickname for details before adding them as a guest', () => {
    let result = register({ nickname: ' Newbie ' });
    expect(result.replies).toEqual([{ type: 'registerDetails', eventId: 'e', nickname: 'Newbie' }]);
    expect(result.state).toBe(initialState);

    result = register({ nickname: 'Newbie', details: { gender: 'Nope', skill: 'Advanced' } });
    expect(result.replies[0].message).toMatch(/gender/);

    result = register({ nickname: 'Newbie', details: { gender: 'Other', skill: 'Beginner' } });
    expect(result.members[1]).toMatchObject({ id: 'new-id', name: 'Newbie', type: 'guest', gender: 'Other', skill: 'Beginner', active: true });
    expect(result.state.players['new-id']).toMatchObject({ name: 'Newbie', skill: 'Beginner', memberId: 'new-id' });
    expect(result.broadcastMembers).toBe(true);
  });
});

describe('nickname suggestions and admins adding players', () => {
  const live = [event('e', 'live')];
  const ANA = { id: 'ana', name: 'Ana Reyes', gender: 'Female', skill: 'Advanced', type: 'member', active: true };
  const BO = { id: 'bo', name: 'Bo Cruz', gender: 'Male', skill: 'Beginner', type: 'guest', active: false };

  it('suggests nicknames to anyone, sharing only the nickname and member or guest', () => {
    const result = send({ type: 'lookupNickname', query: ' re ' }, { members: [ANA, BO] });
    expect(result.replies).toEqual([
      { type: 'nicknameMatches', query: 're', matches: [{ name: 'Ana Reyes', type: 'member' }] },
    ]);
    expect(send({ type: 'lookupNickname', query: 'a' }, { members: [ANA] }).replies[0].matches).toEqual([]);
  });

  it('lets admins add a listed person, linked and with their skill level and badge', () => {
    const result = send(
      { type: 'addPlayer', eventId: 'e', nickname: 'bo cruz' },
      { session: ADMIN, events: live, state: initialState, members: [ANA, BO] }
    );
    expect(result.state.players['new-id']).toMatchObject({
      name: 'Bo Cruz',
      skill: 'Beginner',
      memberId: 'bo',
      memberType: 'guest',
      registered: false,
    });
    expect(result.members[1].active).toBe(true);
    expect(result.replies).toEqual([]);
  });

  it('lets admins add someone new as a guest, also to a draft', () => {
    const result = send(
      { type: 'addPlayer', eventId: 'd', nickname: 'Cy', details: { gender: 'Other', skill: 'Advanced' } },
      { session: ADMIN, events: [event('d', 'draft')], state: initialState, members: [] }
    );
    expect(result.members[0]).toMatchObject({ name: 'Cy', type: 'guest' });
    expect(result.state.players['new-id']).toMatchObject({ name: 'Cy', memberType: 'guest', skill: 'Advanced' });
  });

  it('keeps adding players to admins, and out of ended events', () => {
    expect(send({ type: 'addPlayer', eventId: 'e', nickname: 'X' }, { events: live, state: initialState }).replies[0].message).toMatch(/Only the admin/);
    expect(
      send({ type: 'addPlayer', eventId: 'x', nickname: 'X' }, { session: ADMIN, events: [event('x', 'ended')], state: initialState })
        .replies[0].message
    ).toMatch(/ended/);
  });
});

describe('a removed player coming back', () => {
  it('registers as their old player, so the leaderboard keeps one record', () => {
    const live = [event('e', 'live')];
    const ANA = { id: 'ana', name: 'Ana Reyes', gender: 'Female', skill: 'Advanced', type: 'member', active: true };
    let state = send(
      { type: 'addPlayer', eventId: 'e', nickname: 'Ana Reyes' },
      { session: ADMIN, events: live, state: initialState, members: [ANA], newId: 'p1' }
    ).state;
    for (const action of [{ type: 'RETURN_PLAYER', playerId: 'p1' }, { type: 'REMOVE_PLAYER', playerId: 'p1' }]) {
      state = send({ type: 'action', eventId: 'e', action }, { session: ADMIN, events: live, state }).state;
    }
    expect(state.players.p1.removed).toBe(true);

    const result = send(
      { type: 'register', eventId: 'e', nickname: 'ana' + ' reyes' },
      { events: live, state, members: [ANA], newId: 'p2' }
    );
    expect(Object.keys(result.state.players)).toEqual(['p1']);
    expect(result.state.players.p1.removed).toBe(false);
    expect(result.state.onHold).toEqual(['p1']);
    expect(result.replies).toContainEqual(expect.objectContaining({ type: 'registered', playerId: 'p1' }));
  });
});

describe('undoing a start, and correcting an ended event', () => {
  /** A live event 'e' with one result recorded and court 1 in play again. */
  function played() {
    const events = [event('e', 'live', { capacity: 20 })];
    let state = stateWith(9, events);
    const act = (action) => {
      state = send({ type: 'action', eventId: 'e', action }, { session: ADMIN, events, state }).state;
    };
    act({ type: 'START_MATCH', courtId: 1, startedAt: 'a' });
    act({ type: 'FINISH_MATCH', courtId: 1, scores: [11, 4], finishedAt: 'b' });
    act({ type: 'START_MATCH', courtId: 1, startedAt: 'c' });
    return { events, state };
  }

  it('takes a live event back to registration, calling off matches but keeping results', () => {
    const { events, state } = played();
    const result = send({ type: 'backToRegistration', eventId: 'e' }, { session: ADMIN, events, state });
    expect(result.events[0]).toMatchObject({ status: 'open', startedAt: null });
    expect(result.state.playStarted).toBe(false);
    expect(result.state.courts.every((c) => c.playerIds === null)).toBe(true);
    expect(result.state.matchHistory).toEqual(state.matchHistory);
    expect(result.state.players).toEqual(state.players);
    expect(result.broadcastState).toBe(true);

    // Visitors can still register.
    const joined = send(
      { type: 'register', eventId: 'e', nickname: 'Late', details: { gender: 'Other', skill: 'Beginner' } },
      { events: result.events, state: result.state }
    );
    expect(joined.state.players['new-id']).toBeTruthy();
  });

  it('reopens an ended event for corrections only, keeping it ended and its podium current', () => {
    const { events, state } = played();
    const ended = send({ type: 'endEvent', eventId: 'e' }, { session: ADMIN, events, state });
    const reopened = send({ type: 'reopenEvent', eventId: 'e' }, { session: ADMIN, events: ended.events, state: ended.state });
    expect(reopened.events[0]).toMatchObject({ status: 'ended', editing: true });

    const ctx = { session: ADMIN, events: reopened.events, state: ended.state };
    for (const action of [{ type: 'ADD_PLAYER', player: { id: 'z', name: 'Z', skill: 'Beginner' } }, { type: 'START_PLAY' }]) {
      const refused = send({ type: 'action', eventId: 'e', action }, ctx);
      expect(refused.state).toBe(ended.state);
      expect(refused.replies[0].message).toMatch(/only results and levels/);
    }

    // Flip the only result: the podium on the event follows straight away.
    const fixed = send({ type: 'action', eventId: 'e', action: { type: 'EDIT_RESULT', matchId: 1, scores: [4, 11] } }, ctx);
    expect(fixed.state.matchHistory[0].scores).toEqual([4, 11]);
    const winners = fixed.state.matchHistory[0].playerIds.slice(2);
    const top2 = fixed.events[0].results.podium.slice(0, 2).map((p) => p.name).sort();
    expect(top2).toEqual(winners.map((id) => `P${id}`).sort());

    const done = send({ type: 'finishEditing', eventId: 'e' }, { session: ADMIN, events: fixed.events, state: fixed.state });
    expect(done.events[0]).toMatchObject({ status: 'ended', editing: false });
    const locked = send({ type: 'action', eventId: 'e', action: { type: 'SET_SKILL', playerId: '1', skill: 'Advanced' } }, {
      session: ADMIN,
      events: done.events,
      state: done.state,
    });
    expect(locked.replies[0].message).toMatch(/ended/);
  });
});

describe('who changed a match', () => {
  const events = [event('e', 'live', { capacity: 20 })];
  const OWNER = { isOrganizer: true, isOwner: true, eventId: null };
  const SUB = { isOrganizer: true, isOwner: false, subEventId: 'e', eventId: null };

  it('records who changed a matchup and who corrected a score, from how they signed in', () => {
    let state = stateWith(6, events);
    const act = (session, action) => {
      state = send({ type: 'action', eventId: 'e', action }, { session, events, state, subPasscodes: { e: 'x' } }).state;
    };
    act(ADMIN, { type: 'START_PLAY' });
    const [a, b, c] = state.courts[0].playerIds;
    // The browser can't claim to be someone else.
    act(SUB, { type: 'CHANGE_MATCHUP', courtId: 1, playerIds: [a, b, c, state.queue[0]], by: 'owner' });
    act(ADMIN, { type: 'CHANGE_MATCHUP', courtId: 1, playerIds: [a, b, state.queue[0], state.queue[1]] });
    act(SUB, { type: 'START_MATCH', courtId: 1, startedAt: 'a' });
    act(SUB, { type: 'FINISH_MATCH', courtId: 1, scores: [11, 4], finishedAt: 'b' });
    const [first, second] = state.matchHistory[0].matchupChanges;
    expect(state.matchHistory[0].matchupChangedBy).toEqual(['sub-organizer', 'organizer']);
    expect(first).toMatchObject({ by: 'sub-organizer', at: new Date(1_000_000).toISOString() });
    expect(first.to).toEqual(second.from);
    expect(second.to).toEqual(state.matchHistory[0].teams.flat());

    act(OWNER, { type: 'EDIT_RESULT', matchId: 1, scores: [11, 6] });
    expect(state.matchHistory[0].editedBy).toEqual(['owner']);
    expect(state.matchHistory[0].scoreEdits).toEqual([
      { by: 'owner', at: new Date(1_000_000).toISOString(), from: [11, 4], to: [11, 6] },
    ]);
  });

  it('leaves matches picked by matchmaking unmarked', () => {
    let state = stateWith(4, events);
    const act = (action) => {
      state = send({ type: 'action', eventId: 'e', action }, { session: ADMIN, events, state }).state;
    };
    act({ type: 'START_PLAY' });
    act({ type: 'START_MATCH', courtId: 1, startedAt: 'a' });
    act({ type: 'FINISH_MATCH', courtId: 1, scores: [11, 4], finishedAt: 'b' });
    expect(state.matchHistory[0]).not.toHaveProperty('matchupChangedBy');
    expect(state.matchHistory[0]).not.toHaveProperty('editedBy');
  });
});

describe('dashboard', () => {
  const events = [event('e', 'ended', { startedAt: new Date(1_000_000).toISOString(), fee: 100 })];
  const allStates = { e: stateWith(4, [event('e', 'live')]) };

  it('sends full admins the numbers, worked out from every event', () => {
    const result = send({ type: 'dashboard', range: 'all' }, { session: ADMIN, events, allStates });
    expect(result.replies[0]).toMatchObject({ type: 'dashboard', range: 'all' });
    expect(result.replies[0].data.overview.events).toBe(1);
    expect(result.replies[0].data.collections.total).toBe(400);
    expect(send({ type: 'dashboard', range: 'forever' }, { session: ADMIN, events, allStates }).replies[0].range).toBe('30d');
  });

  it('is refused for visitors and sub-organizers', () => {
    expect(send({ type: 'dashboard' }, { events, allStates }).replies[0].message).toMatch(/Only the admin/);
    const sub = { isOrganizer: true, isOwner: false, subEventId: 'x', eventId: null };
    const live = [...events, event('x', 'live')];
    expect(send({ type: 'dashboard' }, { session: sub, events: live, allStates }).replies[0].message).toMatch(/main organizer/);
  });
});

describe('member totals', () => {
  it('are for full admins only', () => {
    const events = [event('e', 'ended', { startedAt: new Date(1_000_000).toISOString() })];
    const allStates = { e: stateWith(4, [event('e', 'live')]) };
    expect(send({ type: 'memberStats' }, { session: ADMIN, events, allStates }).replies[0]).toEqual({ type: 'memberStats', stats: {} });
    expect(send({ type: 'memberStats' }, { events, allStates }).replies[0].message).toMatch(/Only the admin/);
  });
});

describe('homepage rankings', () => {
  it('are for anyone, all time unless a known range is asked for', () => {
    const events = [event('e', 'ended', { startedAt: new Date(1_000_000).toISOString() })];
    const allStates = { e: stateWith(4, [event('e', 'live')]) };
    const all = send({ type: 'rankings' }, { events, allStates });
    expect(all.replies[0]).toMatchObject({ type: 'rankings', range: 'all' });
    expect(all.replies[0].data.events).toBe(1);
    expect(send({ type: 'rankings', range: '7d' }, { events, allStates }).replies[0].range).toBe('7d');
    expect(send({ type: 'rankings', range: '90d' }, { events, allStates }).replies[0].range).toBe('all');
    expect(wantsAllStates(JSON.stringify({ type: 'rankings' }))).toBe(true);
  });
});

describe('ranking settings', () => {
  it('saves the rule and minimum games, and re-ranks an ended event when they change', () => {
    const events = [event('e', 'live', { capacity: 20 })];
    let state = stateWith(5, events);
    const act = (action) => {
      state = send({ type: 'action', eventId: 'e', action }, { session: ADMIN, events, state }).state;
    };
    act({ type: 'START_PLAY' });
    act({ type: 'START_MATCH', courtId: 1, startedAt: 'a' });
    act({ type: 'FINISH_MATCH', courtId: 1, scores: [11, 4], finishedAt: 'b' });
    const ended = send({ type: 'endEvent', eventId: 'e' }, { session: ADMIN, events, state });

    const edit = (details, session = ADMIN) =>
      send({ type: 'updateEvent', eventId: 'e', details: { ...DETAILS, ...details } }, { session, events: ended.events, state: ended.state });
    const wins = edit({ ranking: 'wins' });
    expect(wins.events[0].ranking).toBe('wins');
    // Worked out again (summarize's rules are tested in events.test.js).
    expect(wins.events[0].results).not.toBe(ended.events[0].results);
    expect(wins.broadcastEvents).toBe(true);

    // Only the details changing leaves the podium alone.
    const renamed = edit({ name: 'Renamed' });
    expect(renamed.events[0].results).toBe(ended.events[0].results);

    const sub = { isOrganizer: true, isOwner: false, subEventId: 'e', eventId: null };
    const bySub = send({ type: 'updateEvent', eventId: 'e', details: { ...DETAILS, ranking: 'wins' } }, { session: sub, events, state });
    expect(bySub.replies[0].message).toMatch(/main organizer/);
  });
});

describe('Hide Team-ups', () => {
  it('lets admins hide Team-up players from an ended event\'s podium and show them again', () => {
    const live = [event('e', 'live', { capacity: 20 })];
    let state = stateWith(4, live);
    state = send({ type: 'action', eventId: 'e', action: { type: 'START_MATCH', courtId: 1, startedAt: 'a' } }, { session: ADMIN, events: live, state }).state;
    state = send({ type: 'action', eventId: 'e', action: { type: 'FINISH_MATCH', courtId: 1, scores: [11, 4], finishedAt: 'b' } }, { session: ADMIN, events: live, state }).state;
    // The winners played as a Team-up pair.
    const [match] = state.matchHistory;
    state = { ...state, matchHistory: [{ ...match, teamUp: [true, false] }] };
    const ended = send({ type: 'endEvent', eventId: 'e' }, { session: ADMIN, events: live, state });
    const winners = match.playerIds.slice(0, 2).map((id) => `P${id}`);
    const podium = (events) => events[0].results.podium.map((p) => p.name);
    expect(podium(ended.events)).toEqual(expect.arrayContaining(winners));

    const hide = { type: 'action', eventId: 'e', action: { type: 'SET_HIDE_TEAM_UPS', on: true } };
    const hidden = send(hide, { session: ADMIN, events: ended.events, state: ended.state });
    expect(hidden.state.hideTeamUps).toBe(true);
    expect(podium(hidden.events)).not.toEqual(expect.arrayContaining([winners[0]]));
    expect(podium(hidden.events)).toHaveLength(2);

    const shown = send(
      { ...hide, action: { type: 'SET_HIDE_TEAM_UPS', on: false } },
      { session: ADMIN, events: hidden.events, state: hidden.state }
    );
    expect(podium(shown.events)).toEqual(expect.arrayContaining(winners));

    const refused = send(hide, { session: VIEWER, events: ended.events, state: ended.state });
    expect(refused.state).toBe(ended.state);
    expect(refused.replies[0].type).toBe('error');
  });
});

describe('Super Settings', () => {
  it('deletes an event, its stored state and its registration keys', () => {
    const events = [event('a', 'ended'), event('b', 'live')];
    const claims = { 'a:1': 'k1', 'b:2': 'k2' };
    const result = send({ type: 'deleteEvent', eventId: 'a' }, { session: ADMIN, events, claims });
    expect(result.events.map((e) => e.id)).toEqual(['b']);
    expect(result.deletedEventId).toBe('a');
    expect(result.claims).toEqual({ 'b:2': 'k2' });
    expect(result.broadcastEvents).toBe(true);
    expect(send({ type: 'deleteEvent', eventId: 'zzz' }, { session: ADMIN, events }).replies[0].type).toBe('error');
  });

  it('lets admins correct a result on any ended event, updating its podium', () => {
    const live = [event('e', 'live', { capacity: 20 })];
    let state = stateWith(4, live);
    state = send({ type: 'action', eventId: 'e', action: { type: 'START_MATCH', courtId: 1, startedAt: 'a' } }, { session: ADMIN, events: live, state }).state;
    state = send({ type: 'action', eventId: 'e', action: { type: 'FINISH_MATCH', courtId: 1, scores: [11, 4], finishedAt: 'b' } }, { session: ADMIN, events: live, state }).state;
    const ended = send({ type: 'endEvent', eventId: 'e' }, { session: ADMIN, events: live, state });

    const fixed = send(
      { type: 'action', eventId: 'e', action: { type: 'EDIT_RESULT', matchId: 1, scores: [4, 11] } },
      { session: ADMIN, events: ended.events, state: ended.state }
    );
    expect(fixed.state.matchHistory[0].scores).toEqual([4, 11]);
    expect(fixed.events[0].editing).toBeFalsy();
    const winners = fixed.state.matchHistory[0].playerIds.slice(2).map((id) => `P${id}`).sort();
    expect(fixed.events[0].results.podium.slice(0, 2).map((p) => p.name).sort()).toEqual(winners);

    // Anything else on an ended event is still refused.
    const refused = send(
      { type: 'action', eventId: 'e', action: { type: 'SET_SKILL', playerId: '1', skill: 'Advanced' } },
      { session: ADMIN, events: ended.events, state: ended.state }
    );
    expect(refused.replies[0].message).toMatch(/ended/);
  });
});

describe('waitlist', () => {
  const details = { gender: 'Other', skill: 'Beginner' };
  const events = [event('e', 'live')]; // capacity 6

  it('puts visitors on the waitlist once the event is full, in sign-up order', () => {
    let { state } = { state: stateWith(6) };
    const first = send(
      { type: 'register', eventId: 'e', nickname: 'Gwen', details },
      { events, state, newId: 'w1', now: 1000 }
    );
    expect(first.state.players.w1).toMatchObject({ waitlisted: true, registeredAt: new Date(1000).toISOString() });
    expect(first.state.queue).not.toContain('w1');
    expect(first.replies).toContainEqual(expect.objectContaining({ type: 'registered', waitlisted: true, waitlistPosition: 1 }));
    expect(first.events[0]).toMatchObject({ signups: 6, waitlisted: 1 });

    const second = send(
      { type: 'register', eventId: 'e', nickname: 'Hal', details },
      { events: first.events, state: first.state, newId: 'w2', now: 2000 }
    );
    expect(second.replies).toContainEqual(expect.objectContaining({ waitlistPosition: 2 }));
    expect(waitlistOf(second.state).map((p) => p.id)).toEqual(['w1', 'w2']);

    // Nicknames stay unique across the waitlist too.
    expect(send({ type: 'register', eventId: 'e', nickname: 'gwen', details }, { events, state: second.state }).replies[0].message).toMatch(/already registered/);
  });

  it("still tells an admin's Add Player that the event is full", () => {
    const result = send({ type: 'addPlayer', eventId: 'e', nickname: 'Zed', details }, { session: ADMIN, events, state: stateWith(6) });
    expect(result.replies[0].message).toBe('Event is full (6/6).');
  });

  it('lets admins move people between the event and the waitlist, needing a free spot to move in', () => {
    const joined = send({ type: 'register', eventId: 'e', nickname: 'Gwen', details }, { events, state: stateWith(6), newId: 'w1' });
    const act = (state, action, session = ADMIN) => send({ type: 'action', eventId: 'e', action }, { session, events, state });

    const blocked = act(joined.state, { type: 'PROMOTE_PLAYER', playerId: 'w1' });
    expect(blocked.replies[0].message).toBe('Event is full (6/6). Free a spot first.');
    expect(act(joined.state, { type: 'PROMOTE_PLAYER', playerId: 'w1' }, VIEWER).replies[0].message).toMatch(/Only the admin/);

    // Player 5 waits in Up Next (1–4 are on court): move them out, then Gwen in.
    const moved = act(joined.state, { type: 'MOVE_TO_WAITLIST', playerId: '5' });
    expect(moved.state.players['5'].waitlisted).toBe(true);
    expect(moved.events[0]).toMatchObject({ signups: 5, waitlisted: 2 });
    const promoted = act(moved.state, { type: 'PROMOTE_PLAYER', playerId: 'w1' });
    expect(promoted.state.players.w1.waitlisted).toBeUndefined();
    // Like any new player, they start On Hold.
    expect(promoted.state.onHold).toContain('w1');
    expect(promoted.state.queue).not.toContain('w1');
  });
});

describe('new players start On Hold', () => {
  it('puts players added by the organizer On Hold, until they are put in the queue', () => {
    const events = [event('e', 'live')];
    let state = initialState;
    for (const id of ['1', '2', '3', '4']) {
      state = send({ type: 'action', eventId: 'e', action: addPlayer(id) }, { session: ADMIN, events, state }).state;
    }
    expect(state.onHold).toEqual(['1', '2', '3', '4']);
    expect(state.courts[0].playerIds).toBeNull();

    state = send({ type: 'action', eventId: 'e', action: { type: 'RETURN_PLAYER', playerId: '3' } }, { session: ADMIN, events, state }).state;
    expect(state.queue).toEqual(['3']);
    const all = send({ type: 'action', eventId: 'e', action: { type: 'RETURN_ALL' } }, { session: ADMIN, events, state }).state;
    expect(all.onHold).toEqual([]);
    expect(all.courts[0].playerIds).toHaveLength(4);
  });
});

describe("the owner's list", () => {
  const OWNER = { isOrganizer: true, isOwner: true, eventId: null };
  const person = (id, name, extra = {}) => ({
    id, name, gender: 'Female', skill: 'Intermediate', type: 'member', active: true, ...extra,
  });
  const members = [person('m1', 'Ana'), person('m2', 'Ben', { type: 'guest' }), person('m3', 'Cy', { active: false }), person('m4', 'Dee')];

  it('lets only the owner change their list, keeping known ids in order without repeats', () => {
    const list = { type: 'setOwnerList', memberIds: ['m3', 'zzz', 'm1', 'm3'] };
    const result = send(list, { session: OWNER, members });
    expect(result.ownerList).toEqual(['m3', 'm1']);
    expect(result.broadcastOwnerList).toBe(true);
    expect(result.replies).toEqual([{ type: 'ownerList', memberIds: ['m3', 'm1'] }]);
    for (const session of [ADMIN, VIEWER]) {
      const refused = send(list, { session, members, ownerList: ['m1'] });
      expect(refused.ownerList).toEqual(['m1']);
      expect(refused.replies[0].type).toBe('error');
    }
  });

  it('registers everyone picked, in order and On Hold, skipping anyone already in', () => {
    const events = [event('e', 'live', { capacity: 10 })];
    let state = send({ type: 'addPlayer', eventId: 'e', nickname: 'Ben' }, { session: ADMIN, events, state: initialState, members }).state;
    const result = send(
      { type: 'registerMany', eventId: 'e', memberIds: ['m3', 'm1', 'm2'] },
      { session: OWNER, events, state, members }
    );
    state = result.state;
    expect(result.replies).toEqual([
      { type: 'registeredMany', eventId: 'e', added: ['Cy', 'Ana'], waitlisted: [], skipped: [{ name: 'Ben', reason: 'Already in' }] },
    ]);
    expect(state.onHold.map((id) => state.players[id].name)).toEqual(['Ben', 'Cy', 'Ana']);
    expect(state.players['id-2']).toMatchObject({ name: 'Ana', memberId: 'm1', memberType: 'member' });
    // Cy was inactive on the roster and is active again.
    expect(result.members.find((m) => m.id === 'm3').active).toBe(true);
    expect(result.broadcastMembers).toBe(true);
    expect(result.events[0].signups).toBe(3);
  });

  it('puts the rest on the waitlist once the event is full', () => {
    const events = [event('e', 'live', { capacity: 2 })];
    const result = send(
      { type: 'registerMany', eventId: 'e', memberIds: ['m1', 'm2', 'm4'] },
      { session: OWNER, events, state: initialState, members }
    );
    expect(result.replies[0]).toMatchObject({ added: ['Ana', 'Ben'], waitlisted: ['Dee'] });
    expect(result.state.players['id-3'].waitlisted).toBe(true);
  });

  it('is only for the owner, and not on events that are over', () => {
    const many = { type: 'registerMany', eventId: 'e', memberIds: ['m1'] };
    const live = [event('e', 'live')];
    expect(send(many, { session: ADMIN, events: live, state: initialState, members }).replies[0].message).toMatch(/Only the owner/);
    const ended = send(many, { session: OWNER, events: [event('e', 'ended')], state: initialState, members });
    expect(ended.state).toBe(initialState);
    expect(ended.replies[0].message).toMatch(/ended/);
  });

  it('drops someone deleted from the roster from the list', () => {
    const guest = [person('g1', 'Gwen', { type: 'guest' })];
    const result = send({ type: 'deleteMember', memberId: 'g1' }, { session: ADMIN, members: guest, ownerList: ['g1'] });
    expect(result.ownerList).toEqual([]);
    expect(result.broadcastOwnerList).toBe(true);
  });
});

describe('sub-organizers', () => {
  const SUB = 'court-boss';
  const events = [event('e', 'live'), event('o', 'open'), event('d', 'draft')];
  const subPasscodes = { e: SUB };
  const SUB_SESSION = { isOrganizer: true, isOwner: false, subEventId: 'e', eventId: null };

  it('lets the organizer set, change and remove an event’s passcode', () => {
    const set = send({ type: 'setSubPasscode', eventId: 'o', passcode: ' door-42 ' }, { session: ADMIN, events, subPasscodes });
    expect(set.subPasscodes).toEqual({ e: SUB, o: 'door-42' });
    expect(set.broadcastSubPasscodes).toBe(true);
    expect(set.signOutSubs).toBeNull();

    const changed = send({ type: 'setSubPasscode', eventId: 'e', passcode: 'new-one' }, { session: ADMIN, events, subPasscodes });
    expect(changed.subPasscodes).toEqual({ e: 'new-one' });
    expect(changed.signOutSubs).toEqual({ eventId: 'e', reason: 'passcode-changed' });

    const removed = send({ type: 'setSubPasscode', eventId: 'e', passcode: '' }, { session: ADMIN, events, subPasscodes });
    expect(removed.subPasscodes).toEqual({});
    expect(removed.signOutSubs).toEqual({ eventId: 'e', reason: 'passcode-changed' });
  });

  it('refuses passcodes that are too short, or already sign someone in', () => {
    const tryCode = (passcode) =>
      send({ type: 'setSubPasscode', eventId: 'o', passcode }, { session: ADMIN, events, subPasscodes }).replies[0]?.message;
    expect(tryCode('abc')).toMatch(/at least 4/);
    expect(tryCode(PIN)).toMatch(/already used to sign in/);
    expect(tryCode(OWNER_PIN)).toMatch(/already used to sign in/);
    expect(tryCode(SUB)).toMatch(/Another event/);
  });

  it('is set only by full admins, and not on an event that is over', () => {
    const msg = { type: 'setSubPasscode', eventId: 'e', passcode: 'abcd' };
    expect(send(msg, { events, subPasscodes }).replies[0].message).toMatch(/Only the admin/);
    expect(send(msg, { session: SUB_SESSION, events, subPasscodes }).replies[0].message).toMatch(/main organizer/);
    const ended = send(msg, { session: ADMIN, events: [event('e', 'ended')] });
    expect(ended.replies[0].message).toMatch(/isn’t over/);
  });

  it('signs in with the passcode to see and run only that event', () => {
    const result = send({ type: 'auth', pin: SUB }, { events, subPasscodes });
    expect(result.session).toMatchObject({ isOrganizer: true, isOwner: false, subEventId: 'e' });
    expect(result.replies).toEqual([
      { type: 'auth', ok: true, owner: false, eventId: 'e' },
      { type: 'events', events: [events[0]] },
      { type: 'members', members: [] },
    ]);
  });

  it('runs their event, and nothing else', () => {
    const state = stateWith(4);
    const run = (msg) => send(msg, { session: SUB_SESSION, events, state, subPasscodes });
    expect(run({ type: 'action', eventId: 'e', action: { type: 'ADD_COURT' } }).broadcastState).toBe(true);
    expect(run({ type: 'subscribe', eventId: 'e' }).replies[0].type).toBe('state');

    expect(run({ type: 'subscribe', eventId: 'o' }).replies[0].message).toMatch(/only run the event/);
    expect(run({ type: 'startEvent', eventId: 'd' }).replies[0].message).toMatch(/only run the event/);
    for (const type of ['endEvent', 'updateEvent', 'deleteEvent', 'createEvent', 'addMember', 'reopenEvent']) {
      expect(run({ type, eventId: 'e' }).replies[0].message).toMatch(/main organizer/);
    }
    expect(run({ type: 'action', eventId: 'e', action: { type: 'RESET_EVENT' } }).replies[0].message).toMatch(/main organizer/);
  });

  it('stops working once the event ends', () => {
    const state = stateWith(4);
    const ended = send({ type: 'endEvent', eventId: 'e' }, { session: ADMIN, events, state, subPasscodes });
    expect(ended.events[0].status).toBe('ended');
    expect(ended.subPasscodes).toEqual({});
    expect(ended.signOutSubs).toEqual({ eventId: 'e', reason: 'event-ended' });

    const again = send({ type: 'auth', pin: SUB }, { events: ended.events, subPasscodes });
    expect(again.replies[0]).toEqual({ type: 'auth', ok: false, reason: 'wrong-passcode' });
    // A session left over from before is refused too.
    const stale = send({ type: 'action', eventId: 'e', action: { type: 'SET_HIDE_TEAM_UPS', hide: true } }, { session: SUB_SESSION, events: ended.events, state });
    expect(stale.replies[0].message).toMatch(/no longer works/);
  });

  it('stops working when the event is deleted', () => {
    const deleted = send({ type: 'deleteEvent', eventId: 'e' }, { session: ADMIN, events, subPasscodes });
    expect(deleted.subPasscodes).toEqual({});
    expect(deleted.signOutSubs).toEqual({ eventId: 'e', reason: 'event-ended' });
  });
});

describe('parseWeights', () => {
  it('reads three weights', () => {
    expect(parseWeights('80,10,10')).toEqual([80, 10, 10]);
    expect(parseWeights(' 70, 20 ,10 ')).toEqual([70, 20, 10]);
    expect(parseWeights('60/20/20')).toEqual([60, 20, 20]);
  });

  it('falls back to 80/10/10 when the setting is missing or unusable', () => {
    for (const bad of [undefined, '', '80,20', 'a,b,c', '-5,50,55', '0,0,0']) {
      expect(parseWeights(bad)).toEqual([80, 10, 10]);
    }
  });
});

describe('malformed messages', () => {
  it('are rejected', () => {
    const result = handleMessage({
      message: 'not json',
      session: ADMIN,
      events: [],
      eventId: null,
      state: null,
      pin: PIN,
      now: 0,
      failures: NO_FAILURES,
    });
    expect(result.replies[0].type).toBe('error');
  });
});
