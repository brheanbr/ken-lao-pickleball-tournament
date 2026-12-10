import { describe, it, expect } from 'vitest';
import { buildDashboard, buildMemberStats, buildRankings } from './dashboard.js';

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse('2026-12-10T12:00:00Z');
const daysAgo = (n) => new Date(NOW - n * DAY).toISOString();

const event = (id, status, ago, extra = {}) => ({
  id,
  name: `Event ${id}`,
  status,
  startsAt: daysAgo(ago).slice(0, 16),
  startedAt: status === 'draft' || status === 'open' ? null : daysAgo(ago),
  capacity: 16,
  fee: 0,
  ...extra,
});

const player = (id, name, record = {}, extra = {}) => ({
  id,
  name,
  skill: 'Intermediate',
  wins: 0,
  losses: 0,
  pointsFor: 0,
  pointsAgainst: 0,
  ...record,
  ...extra,
});

const state = (players, matches = []) => ({
  players: Object.fromEntries(players.map((p) => [p.id, p])),
  matchHistory: matches,
  courts: [],
  queue: [],
});

const person = (id, name, type = 'member', extra = {}) => ({ id, name, type, active: true, createdAt: daysAgo(200), ...extra });

const members = [
  person('ana', 'Ana'),
  person('ben', 'Ben'),
  person('gia', 'Gia', 'guest', { createdAt: daysAgo(20) }),
  person('old', 'Oldie'),
  person('new', 'Newbie'),
  person('off', 'Retired', 'member', { active: false }),
];

// Two events in the last 30 days, one 40 days ago, one 120 days ago; plus a
// draft and an open event that haven't been played.
const events = [
  event('e1', 'ended', 120),
  event('e2', 'ended', 40),
  event('e3', 'ended', 20, { fee: 150 }),
  event('e4', 'live', 2),
  event('d', 'draft', 1),
  event('o', 'open', 1),
];
const states = {
  e1: state([player('1', 'Ana', { wins: 2, losses: 1 }, { memberId: 'ana' }), player('2', 'Oldie', { wins: 1 }, { memberId: 'old' })]),
  e2: state([player('1', 'Ana', { wins: 3 }, { memberId: 'ana' }), player('2', 'Gia', { losses: 3 }, { memberId: 'gia', memberType: 'guest' })]),
  e3: state(
    [
      player('1', 'Ana', { wins: 4, losses: 2, pointsFor: 60, pointsAgainst: 40 }, { memberId: 'ana' }),
      player('2', 'Ben', { wins: 6, pointsFor: 66, pointsAgainst: 30 }, { memberId: 'ben' }),
      player('3', 'Gia', { wins: 1, losses: 1 }, { memberId: 'gia', memberType: 'guest' }),
      // Not counted: waiting on the list, or gone before playing.
      player('4', 'Wait', {}, { waitlisted: true }),
      player('5', 'Gone', {}, { removed: true }),
      // Gone after playing: still came.
      player('6', 'Left', { losses: 2 }, { removed: true }),
    ],
    [{ durationMs: 20 * 60_000 }, { durationMs: 10 * 60_000 }, { durationMs: null }]
  ),
  e4: state([
    player('1', 'Ana', { wins: 1 }, { memberId: 'ana' }),
    player('2', 'Gia', {}, { memberId: 'gia', memberType: 'guest' }),
    player('3', 'Newbie', { wins: 1, losses: 1 }, { memberId: 'new' }),
    // An older player with no link joins up by nickname.
    player('4', 'ben', { wins: 2 }),
  ]),
  d: state([player('1', 'Ana')]),
  o: state([player('1', 'Ana')]),
};

const build = (range) => buildDashboard({ events, states, members, now: NOW, range });

describe('buildDashboard', () => {
  it('counts the played events in the range, and the window before', () => {
    const { overview } = build('30d');
    expect(overview).toMatchObject({ events: 2, matches: 3, players: 5, avgPlayers: 4, avgMatchMs: 15 * 60_000, newGuests: 1 });
    expect(overview.previous).toMatchObject({ events: 1, players: 2, avgMatchMs: null, newGuests: 0 });
    expect(build('all').overview.events).toBe(4);
    expect(build('all').overview.previous).toBeNull();
  });

  it('falls back to 30 days for an unknown range', () => {
    expect(build('forever').overview.events).toBe(2);
  });

  it('charts members and guests per event, oldest first', () => {
    expect(build('30d').trend.map(({ eventId, members: m, guests }) => [eventId, m, guests])).toEqual([
      ['e3', 3, 1],
      ['e4', 3, 1],
    ]);
  });

  it('adds up records across events, joining players by their link or nickname', () => {
    const { rankings } = build('30d');
    const ben = rankings.players.find((p) => p.name === 'Ben');
    expect(ben).toMatchObject({ events: 2, games: 8, wins: 8, losses: 0 });
    const ana = rankings.players.find((p) => p.name === 'Ana');
    expect(ana).toMatchObject({ events: 2, games: 7, wins: 5, losses: 2 });
    // Half the most games (8), so 4 to rank by win %.
    expect(rankings.min).toBe(4);
    expect(rankings.players.slice(0, 2).map((p) => p.name)).toEqual(['Ben', 'Ana']);
    // Newbie (1-1) and Gia (1-1) have too few games, so they're below Ana.
    expect(rankings.players.find((p) => p.name === 'Newbie').qualified).toBe(false);
  });

  it('lists regulars, guests who come often, members away 30+ days and newcomers', () => {
    const all = build('all').activity;
    expect(all.regulars[0]).toMatchObject({ name: 'Ana', events: 4 });
    expect(all.frequentGuests.map((p) => p.name)).toEqual(['Gia']);
    expect(build('30d').activity.frequentGuests).toEqual([]);
    // Oldie last played 120 days ago; inactive members aren't listed.
    const lapsed = build('30d').activity.lapsedMembers;
    expect(lapsed.map((m) => m.name)).toEqual(['Oldie']);
    expect(build('30d').activity.newcomers.map((p) => p.name).sort()).toEqual(['Ben', 'Left', 'Newbie']);
  });

  it('lists a member who has never played as away', () => {
    const dashboard = buildDashboard({ events, states, members: [...members, person('zed', 'Zed')], now: NOW, range: '30d' });
    expect(dashboard.activity.lapsedMembers.map((m) => [m.name, m.lastPlayed])).toEqual([
      ['Oldie', daysAgo(120)],
      ['Zed', null],
    ]);
  });

  it('expects each ended event’s fee times the players who came', () => {
    const { collections } = build('all');
    expect(collections.events.map((e) => [e.eventId, e.players, e.expected])).toEqual([
      ['e1', 2, 0],
      ['e2', 2, 0],
      ['e3', 4, 600],
    ]);
    expect(collections.total).toBe(600);
  });
});

describe('buildRankings', () => {
  const rankings = (range) => buildRankings({ events, states, members, now: NOW, range });

  it('ranks everyone across the period with only public details', () => {
    const all = rankings('all');
    expect(all.events).toBe(4);
    expect(all.players[0]).toEqual({
      name: 'Ben',
      type: 'member',
      events: 2,
      games: 8,
      wins: 8,
      losses: 0,
      pointsFor: 66,
      pointsAgainst: 30,
      qualified: true,
    });
  });

  it('covers the last 30 or 7 days', () => {
    expect(rankings('30d').events).toBe(2);
    const week = rankings('7d');
    expect(week.events).toBe(1);
    expect(week.players.map((p) => p.name)).toContain('Newbie');
    expect(week.players.map((p) => p.name)).not.toContain('Left');
  });
});

describe('buildMemberStats', () => {
  it('totals each person on the list across every played event', () => {
    const stats = buildMemberStats({ events, states, members, now: NOW });
    expect(stats.ana).toEqual({ games: 13, events: 4, wins: 10, losses: 3, lastPlayed: daysAgo(2) });
    // The unlinked "ben" joins Ben by nickname.
    expect(stats.ben).toMatchObject({ games: 8, events: 2 });
    expect(stats.gia).toMatchObject({ games: 5, events: 3 });
    // Never came, or not on the list: no entry.
    expect(stats.off).toBeUndefined();
    expect(Object.keys(stats)).not.toContain('name:left');
  });
});
