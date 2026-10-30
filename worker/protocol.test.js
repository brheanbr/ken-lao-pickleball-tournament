import { describe, it, expect } from 'vitest';
import { initialState } from '../src/state/tournamentReducer.js';
import {
  handleMessage,
  LOCKOUT_MS,
  MAX_FAILURES,
  NO_FAILURES,
  parseWeights,
  targetEventId,
} from './protocol.js';

const PIN = 'secret-123';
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
    now: 1_000_000,
    failures: NO_FAILURES,
    seed: 1,
    weights: [80, 10, 10],
    newId: 'new-id',
    ...overrides,
  });
}

const addPlayer = (id, name = `P${id}`) => ({
  type: 'ADD_PLAYER',
  player: { id, name, skill: 'Beginner' },
});

/** A game state with `count` players, built through the protocol as the admin. */
function stateWith(count, events = [event('e', 'live')]) {
  let state = initialState;
  for (let i = 1; i <= count; i++) {
    state = send(
      { type: 'action', eventId: 'e', action: addPlayer(String(i)) },
      { session: ADMIN, events, state }
    ).state;
  }
  return state;
}

describe('signing in', () => {
  it('unlocks the admin with the right passcode and sends them every event', () => {
    const events = [event('d', 'draft'), event('l', 'live')];
    const result = send({ type: 'auth', pin: PIN }, { events });
    expect(result.session.isOrganizer).toBe(true);
    expect(result.replies).toEqual([
      { type: 'auth', ok: true },
      { type: 'events', events },
    ]);
  });

  it('rejects a wrong passcode and counts the failure', () => {
    const result = send({ type: 'auth', pin: 'guess' });
    expect(result.session.isOrganizer).toBe(false);
    expect(result.replies[0]).toMatchObject({ ok: false, reason: 'wrong-passcode' });
    expect(result.failures.count).toBe(1);
  });

  it('refuses everyone when no passcode is configured', () => {
    const result = send({ type: 'auth', pin: '' }, { pin: undefined });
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
    expect(result.session).toEqual({ isOrganizer: false, eventId: null });
    expect(result.replies[1]).toEqual({ type: 'events', events: [events[1]] });
  });
});

describe('events', () => {
  it('lets the admin create a draft: no players, no courts, matches not started', () => {
    const result = send({ type: 'createEvent', details: DETAILS }, { session: ADMIN });
    expect(result.events[0]).toMatchObject({ id: 'new-id', status: 'draft', name: 'Friday Open Play' });
    expect(result.state).toEqual({ ...initialState, courts: [], playStarted: false });
    expect(result.broadcastEvents).toBe(true);
    expect(result.replies).toEqual([{ type: 'created', eventId: 'new-id' }]);
  });

  it('rejects invalid details', () => {
    const result = send({ type: 'createEvent', details: { ...DETAILS, name: '' } }, { session: ADMIN });
    expect(result.events).toEqual([]);
    expect(result.replies[0].type).toBe('error');
  });

  it('only lets the admin manage events', () => {
    for (const type of ['createEvent', 'updateEvent', 'startEvent', 'endEvent', 'reopenEvent']) {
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
    for (const id of ['1', '2', '3', '4']) {
      state = send(
        { type: 'action', eventId: 'e', action: { ...addPlayer(id), match: { seed: 7, weights: [1, 0, 0] } } },
        { session: ADMIN, events, state, weights: [0, 0, 1] }
      ).state;
    }
    expect(state.courts[0].matchedBy).toBe('fresh');
  });
});

describe('registration', () => {
  const events = [event('e', 'live')];

  it('lets anyone register a nickname and skill level on a live event', () => {
    const result = send(
      { type: 'register', eventId: 'e', nickname: ' Gwen ', skill: 'Advanced' },
      { events, state: initialState }
    );
    expect(result.state.players['new-id']).toMatchObject({
      name: 'Gwen',
      skill: 'Advanced',
      registered: true,
    });
    expect(result.broadcastState).toBe(true);
    expect(result.replies).toEqual([{ type: 'registered', eventId: 'e', playerId: 'new-id', name: 'Gwen' }]);
  });

  it('uses Intermediate when no valid skill level is given', () => {
    for (const skill of [undefined, 'Pro']) {
      const result = send({ type: 'register', eventId: 'e', nickname: 'Gwen', skill }, { events, state: initialState });
      expect(result.state.players['new-id'].skill).toBe('Intermediate');
    }
  });

  it('turns away duplicate nicknames, a full event, and events that are not live', () => {
    const state = stateWith(2);
    expect(send({ type: 'register', eventId: 'e', nickname: 'p1' }, { events, state }).replies[0].message).toMatch(
      /already registered/
    );
    const full = stateWith(6);
    expect(send({ type: 'register', eventId: 'e', nickname: 'Gwen' }, { events, state: full }).replies[0].message).toBe(
      'Event is full (6/6).'
    );
    for (const status of ['draft', 'ended']) {
      const result = send(
        { type: 'register', eventId: 'e', nickname: 'Gwen' },
        { events: [event('e', status)], state: initialState }
      );
      expect(result.state).toBe(initialState);
      expect(result.replies[0].message).toMatch(/only open while the event is live/);
    }
  });

  it('lets anyone delete a self-registration that has not played', () => {
    let state = send({ type: 'register', eventId: 'e', nickname: 'Gwen' }, { events, state: initialState }).state;
    state = send({ type: 'unregister', eventId: 'e', playerId: 'new-id' }, { events, state }).state;
    expect(state.players['new-id']).toBeUndefined();
  });

  it('keeps a full event deletable before matches start, since nobody is on court', () => {
    let state = { ...initialState, playStarted: false };
    for (const nickname of ['A', 'B', 'C', 'D', 'E', 'F']) {
      state = send({ type: 'register', eventId: 'e', nickname }, { events, state, newId: nickname }).state;
    }
    expect(state.courts.every((c) => c.playerIds === null)).toBe(true);
    state = send({ type: 'unregister', eventId: 'e', playerId: 'A' }, { events, state }).state;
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
