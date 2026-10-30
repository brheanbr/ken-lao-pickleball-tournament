import { describe, it, expect } from 'vitest';
import { initialState, tournamentReducer } from '../src/state/tournamentReducer.js';
import {
  canUnregister,
  canView,
  createEvent,
  endEvent,
  goLive,
  isFull,
  migrateLegacy,
  summarize,
  updateEvent,
  validateDetails,
  validateNickname,
  visibleEvents,
} from './events.js';

const DETAILS = { name: 'Friday Open Play', location: 'Court 5', startsAt: '2026-10-30T18:00', capacity: 16 };
const NOW = Date.parse('2026-10-28T10:00:00Z');

function withPlayers(count, extra = {}) {
  let state = initialState;
  for (let i = 1; i <= count; i++) {
    state = tournamentReducer(state, {
      type: 'ADD_PLAYER',
      player: { id: String(i), name: `P${i}`, skill: 'Beginner', ...extra },
    });
  }
  return state;
}

describe('validateDetails', () => {
  it('accepts and tidies valid details', () => {
    expect(validateDetails({ ...DETAILS, name: '  Friday Open Play ', capacity: '16' })).toEqual({
      details: DETAILS,
    });
    expect(validateDetails({ ...DETAILS, location: '' }).details.location).toBe('');
  });

  it('rejects missing or out-of-range details', () => {
    expect(validateDetails({ ...DETAILS, name: ' ' }).error).toMatch(/name/);
    expect(validateDetails({ ...DETAILS, name: 'x'.repeat(81) }).error).toMatch(/80/);
    expect(validateDetails({ ...DETAILS, startsAt: '' }).error).toMatch(/date/);
    expect(validateDetails({ ...DETAILS, startsAt: '2026-13-45T99:99' }).error).toMatch(/date/);
    for (const capacity of [3, 501, 4.5, 'lots']) {
      expect(validateDetails({ ...DETAILS, capacity }).error).toMatch(/Capacity/);
    }
  });
});

describe('event lifecycle', () => {
  const create = (events, id) => createEvent(events, DETAILS, { id, now: NOW }).events;

  it('creates drafts that only admins can see', () => {
    const events = create([], 'a');
    expect(events[0]).toMatchObject({ id: 'a', status: 'draft', name: 'Friday Open Play' });
    expect(visibleEvents(events, true)).toHaveLength(1);
    expect(visibleEvents(events, false)).toHaveLength(0);
    expect(canView(events[0], false)).toBe(false);
  });

  it('goes live, ends, and stays viewable once ended', () => {
    let events = goLive(create([], 'a'), 'a', NOW).events;
    expect(events[0].status).toBe('live');
    expect(canView(events[0], false)).toBe(true);

    events = endEvent(events, 'a', NOW + 1000).events;
    expect(events[0]).toMatchObject({ status: 'ended', endedAt: new Date(NOW + 1000).toISOString() });
    expect(visibleEvents(events, false)).toHaveLength(1);
  });

  it('allows only one live event at a time, including when reopening', () => {
    let events = create(create([], 'a'), 'b');
    events = goLive(events, 'a', NOW).events;
    expect(goLive(events, 'b', NOW).error).toMatch(/End “Friday Open Play” first/);

    events = endEvent(events, 'a', NOW).events;
    events = goLive(events, 'b', NOW).events;
    expect(goLive(events, 'a', NOW).error).toMatch(/first/); // reopen blocked while b is live
  });

  it('only ends live events', () => {
    expect(endEvent(create([], 'a'), 'a', NOW).error).toMatch(/live/);
  });

  it('edits details', () => {
    const events = updateEvent(create([], 'a'), 'a', { ...DETAILS, name: 'Renamed' }).events;
    expect(events[0].name).toBe('Renamed');
    expect(updateEvent(events, 'zzz', DETAILS).error).toBeTruthy();
  });
});

describe('results', () => {
  const player = (id, wins, losses, pointsFor, pointsAgainst, extra = {}) => ({
    id, name: `P${id}`, skill: 'Beginner', wins, losses, pointsFor, pointsAgainst, ...extra,
  });
  const state = {
    ...initialState,
    players: {
      1: player('1', 2, 1, 30, 25),
      2: player('2', 3, 0, 33, 20),
      3: player('3', 2, 1, 32, 20),
      4: player('4', 0, 3, 15, 33, { removed: true }),
      5: player('5', 0, 0, 0, 0),
    },
    matchHistory: [{}, {}, {}],
  };

  it('keeps the top three who played, ranked like the leaderboard', () => {
    expect(summarize(state)).toEqual({
      podium: [
        { name: 'P2', wins: 3, losses: 0, diff: 13 },
        { name: 'P3', wins: 2, losses: 1, diff: 12 },
        { name: 'P1', wins: 2, losses: 1, diff: 5 },
      ],
      players: 4,
      matches: 3,
    });
  });

  it('has an empty podium when nobody played', () => {
    expect(summarize(initialState).podium).toEqual([]);
    expect(summarize(undefined)).toEqual({ podium: [], players: 0, matches: 0 });
  });

  it('are saved when an event ends and cleared when it reopens', () => {
    let events = goLive(createEvent([], DETAILS, { id: 'a', now: NOW }).events, 'a', NOW).events;
    events = endEvent(events, 'a', NOW, state).events;
    expect(events[0].results.podium.map((p) => p.name)).toEqual(['P2', 'P3', 'P1']);
    events = goLive(events, 'a', NOW).events;
    expect(events[0].results).toBeUndefined();
  });
});

describe('capacity', () => {
  it('is full at capacity; removed players free a spot, held players still count', () => {
    let state = withPlayers(6);
    expect(isFull(state, 6)).toBe(true);
    state = tournamentReducer(state, { type: 'HOLD_PLAYER', playerId: '5' });
    expect(isFull(state, 6)).toBe(true);
    state = tournamentReducer(state, { type: 'REMOVE_PLAYER', playerId: '6' });
    expect(isFull(state, 6)).toBe(false);
  });
});

describe('registration', () => {
  it('checks nicknames', () => {
    const state = withPlayers(2);
    expect(validateNickname(state, '  Gwen ')).toEqual({ name: 'Gwen' });
    expect(validateNickname(state, ' ').error).toMatch(/nickname/);
    expect(validateNickname(state, 'x'.repeat(25)).error).toMatch(/24/);
    expect(validateNickname(state, 'p1').error).toMatch(/already registered/);
  });

  it('lets anyone delete a self-registration that has not played and is not on court', () => {
    // 1–4 are called up to a court; 5 and 6 wait.
    const state = withPlayers(6, { registered: true });
    expect(canUnregister(state, '5', false)).toEqual({ ok: true });
    expect(canUnregister(state, '1', false).error).toMatch(/on a court/);
  });

  it('leaves players the admin added, or who have played, to the admin', () => {
    let state = withPlayers(5);
    expect(canUnregister(state, '5', false).error).toMatch(/admin/);
    expect(canUnregister(state, '5', true)).toEqual({ ok: true });

    state = withPlayers(5, { registered: true });
    state = tournamentReducer(state, { type: 'START_MATCH', courtId: 1, startedAt: 'x' });
    state = tournamentReducer(state, { type: 'FINISH_MATCH', courtId: 1, scores: [11, 3], finishedAt: 'y' });
    const played = state.queue.find((id) => state.players[id].wins + state.players[id].losses > 0);
    expect(canUnregister(state, played, false).error).toMatch(/already played/);
    expect(canUnregister(state, played, true)).toEqual({ ok: true });
  });
});

describe('migrateLegacy', () => {
  it('turns the old single event into an ended "Open Play" event', () => {
    let state = withPlayers(5);
    state = tournamentReducer(state, { type: 'START_MATCH', courtId: 1, startedAt: '2026-10-20T09:00:00.000Z' });
    state = tournamentReducer(state, { type: 'FINISH_MATCH', courtId: 1, scores: [11, 3], finishedAt: '2026-10-20T09:12:00.000Z' });

    const { event, state: kept } = migrateLegacy(state, { id: 'old', now: NOW });
    expect(event).toMatchObject({
      id: 'old',
      name: 'Open Play',
      status: 'ended',
      startsAt: '2026-10-20T09:00',
      capacity: 5,
    });
    expect(kept).toBe(state);
  });

  it('uses now when there are no matches', () => {
    const { event } = migrateLegacy(initialState, { id: 'old', now: NOW });
    expect(event.startsAt).toBe('2026-10-28T10:00');
    expect(event.capacity).toBe(4);
  });
});
