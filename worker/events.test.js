import { describe, it, expect } from 'vitest';
import { initialState, tournamentReducer } from '../src/state/tournamentReducer.js';
import {
  canUnregister,
  canView,
  createEvent,
  endEvent,
  closeRegistration,
  backToRegistration,
  finishEditing,
  goLive,
  isWritable,
  reopenForEdits,
  openRegistration,
  takesRegistrations,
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
      details: { ...DETAILS, description: '', fee: 0, paymentInfo: '' },
    });
    expect(validateDetails({ ...DETAILS, location: '' }).details.location).toBe('');
  });

  it('keeps a description, a fee in pesos and how to pay', () => {
    const { details } = validateDetails({
      ...DETAILS,
      description: '  Bring water.\nParking at the back. ',
      fee: '₱1,500',
      paymentInfo: ' GCash 0917 123 4567 ',
    });
    expect(details).toMatchObject({
      description: 'Bring water.\nParking at the back.',
      fee: 1500,
      paymentInfo: 'GCash 0917 123 4567',
    });
    expect(validateDetails({ ...DETAILS, description: 'x'.repeat(2001) }).error).toMatch(/2000/);
    expect(validateDetails({ ...DETAILS, fee: '-20' }).error).toMatch(/fee/);
    expect(validateDetails({ ...DETAILS, paymentInfo: 'x'.repeat(301) }).error).toMatch(/300/);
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

  it('allows only one live event at a time, and never makes an ended one live again', () => {
    let events = create(create([], 'a'), 'b');
    events = goLive(events, 'a', NOW).events;
    expect(goLive(events, 'b', NOW).error).toMatch(/End “Friday Open Play” first/);

    events = endEvent(events, 'a', NOW).events;
    expect(goLive(events, 'a', NOW).error).toMatch(/can’t go live again/);
    events = goLive(events, 'b', NOW).events;
    expect(events[1].status).toBe('live');
  });

  it('takes a live event back to registration, freeing the live slot', () => {
    let events = goLive(create(create([], 'a'), 'b'), 'a', NOW).events;
    events = backToRegistration(events, 'a').events;
    expect(events[0]).toMatchObject({ status: 'open', startedAt: null });
    expect(backToRegistration(events, 'a').error).toMatch(/Only a live event/);
    expect(goLive(events, 'b', NOW).events[1].status).toBe('live');
  });

  it('reopens an ended event for edits without making it live, and locks it again', () => {
    let events = endEvent(goLive(create([], 'a'), 'a', NOW).events, 'a', NOW).events;
    expect(isWritable(events[0])).toBe(false);
    events = reopenForEdits(events, 'a').events;
    expect(events[0]).toMatchObject({ status: 'ended', editing: true });
    expect(isWritable(events[0])).toBe(true);
    expect(visibleEvents(events, false)).toHaveLength(1);

    events = finishEditing(events, 'a', initialState).events;
    expect(events[0]).toMatchObject({ status: 'ended', editing: false });
    expect(events[0].results).toMatchObject({ podium: [] });
    expect(isWritable(events[0])).toBe(false);
    expect(finishEditing(events, 'a', initialState).error).toBeTruthy();
    expect(reopenForEdits(create([], 'b'), 'b').error).toMatch(/Only an ended event/);
  });

  it('opens a draft for registration, visible to everyone, and closes it again', () => {
    let events = create(create([], 'a'), 'b');
    events = openRegistration(events, 'a', NOW).events;
    events = openRegistration(events, 'b', NOW).events;
    expect(events.map((e) => e.status)).toEqual(['open', 'open']); // any number at once
    expect(events[0].openedAt).toBe(new Date(NOW).toISOString());
    expect(visibleEvents(events, false)).toHaveLength(2);
    expect(takesRegistrations(events[0])).toBe(true);
    expect(openRegistration(events, 'a', NOW).error).toMatch(/Only a draft/);

    events = closeRegistration(events, 'b').events;
    expect(events[1].status).toBe('draft');
    expect(closeRegistration(events, 'b').error).toBeTruthy();

    // An event open for registration starts like a draft.
    events = goLive(events, 'a', NOW).events;
    expect(events[0].status).toBe('live');
    expect(takesRegistrations(events[0])).toBe(true);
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
        { name: 'P2', wins: 3, losses: 0, diff: 13, place: 0 },
        { name: 'P3', wins: 2, losses: 1, diff: 12, place: 1 },
        { name: 'P1', wins: 2, losses: 1, diff: 5, place: 2 },
      ],
      players: 4,
      matches: 3,
      ranking: 3,
    });
  });

  it('gives players in a true tie the same place', () => {
    const tied = {
      ...state,
      players: { ...state.players, 1: player('1', 2, 1, 32, 20), 6: player('6', 1, 2, 20, 30) },
    };
    expect(summarize(tied).podium.map((p) => [p.name, p.place])).toEqual([
      ['P2', 0],
      ['P1', 1],
      ['P3', 1],
      ['P6', 2],
    ]);
  });

  it('leaves Team-up players off the podium when they are hidden', () => {
    const teamed = {
      ...state,
      matchHistory: [{ playerIds: ['2', '3', '1', '4'], teamUp: [true, false], scores: [11, 5] }],
    };
    expect(summarize(teamed).podium.map((p) => p.name)).toEqual(['P2', 'P3', 'P1']);
    const hidden = { ...teamed, hideTeamUps: true };
    expect(summarize(hidden).podium.map((p) => p.name)).toEqual(['P1', 'P4']);
  });

  it('has an empty podium when nobody played', () => {
    expect(summarize(initialState).podium).toEqual([]);
    expect(summarize(undefined)).toEqual({ podium: [], players: 0, matches: 0, ranking: 3 });
  });

  it('are saved when an event ends', () => {
    let events = goLive(createEvent([], DETAILS, { id: 'a', now: NOW }).events, 'a', NOW).events;
    events = endEvent(events, 'a', NOW, state).events;
    expect(events[0].results.podium.map((p) => p.name)).toEqual(['P2', 'P3', 'P1']);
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

  it('lets visitors delete only their own registration, before they play or go on court', () => {
    // 1–4 are called up to a court; 5 and 6 wait.
    const state = withPlayers(6, { registered: true });
    expect(canUnregister(state, '5', false, true)).toEqual({ ok: true });
    expect(canUnregister(state, '5', false, false).error).toMatch(/only delete your own/);
    expect(canUnregister(state, '1', false, true).error).toMatch(/on a court/);
    // Admins can, even on court.
    expect(canUnregister(state, '1', true)).toEqual({ ok: true });
  });

  it('leaves players the admin added, or who have played, to the admin', () => {
    let state = withPlayers(5);
    expect(canUnregister(state, '5', false).error).toMatch(/admin/);
    expect(canUnregister(state, '5', true)).toEqual({ ok: true });

    state = withPlayers(5, { registered: true });
    state = tournamentReducer(state, { type: 'START_MATCH', courtId: 1, startedAt: 'x' });
    state = tournamentReducer(state, { type: 'FINISH_MATCH', courtId: 1, scores: [11, 3], finishedAt: 'y' });
    const played = state.queue.find((id) => state.players[id].wins + state.players[id].losses > 0);
    expect(canUnregister(state, played, false, true).error).toMatch(/already played/);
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

describe('ranking settings', () => {
  it('accepts a ranking rule and minimum games, and leaves them out when not given', () => {
    expect(validateDetails({ ...DETAILS, ranking: 'wins', minGames: 'auto' }).details).toMatchObject({ ranking: 'wins', minGames: 'auto' });
    expect(validateDetails({ ...DETAILS, minGames: 7 }).details.minGames).toBe(7);
    expect(validateDetails(DETAILS).details).not.toHaveProperty('minGames');
    expect(validateDetails({ ...DETAILS, ranking: 'luck' }).error).toMatch(/how players are ranked/);
    expect(validateDetails({ ...DETAILS, minGames: 0 }).error).toMatch(/Minimum games/);
    expect(validateDetails({ ...DETAILS, minGames: '7' }).error).toMatch(/Minimum games/);
  });

  it('starts new events on win % with Auto', () => {
    const { event } = createEvent([], DETAILS, { id: 'e', now: NOW });
    expect(event).toMatchObject({ ranking: 'percent', minGames: 'auto' });
  });

  it('works out the podium with the event’s rule', () => {
    let state = initialState;
    const add = (id, name, wins, losses) => {
      state = tournamentReducer(state, { type: 'ADD_PLAYER', player: { id, name, skill: 'Beginner' } });
      state = { ...state, players: { ...state.players, [id]: { ...state.players[id], wins, losses, pointsFor: wins * 11, pointsAgainst: losses * 11 } } };
    };
    add('1', 'Eric', 6, 0);
    add('2', 'Macky', 8, 1);
    add('3', 'Zed', 7, 2);
    const podium = (ranking) => summarize(state, ranking).podium.map((p) => p.name);
    expect(podium()).toEqual(['Eric', 'Macky', 'Zed']);
    expect(podium({ rule: 'percent', minGames: 'auto' })).toEqual(['Macky', 'Zed', 'Eric']);
    expect(podium({ rule: 'wins', minGames: 3 })).toEqual(['Macky', 'Zed', 'Eric']);
  });
});
