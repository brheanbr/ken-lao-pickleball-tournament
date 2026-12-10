import { isTakingPart } from '../src/state/tournamentReducer.js';
import { MIN_RANKED_GAMES, rankPlayers } from '../src/utils/leaderboard.js';

/**
 * The organizers' Dashboard: numbers across every event that has been
 * played, for a time range. Pure, like events.js; the room loads every
 * event's game state and the protocol replies with the result.
 */

const DAY = 24 * 60 * 60 * 1000;
export const RANGES = { '7d': 7, '30d': 30, '90d': 90, all: null };
export const DEFAULT_RANGE = '30d';
// Members who haven't played in this long are listed under Player activity.
export const LAPSED_DAYS = 30;
// Guests who've come to this many events in the range are listed as regulars
// worth inviting to become members.
export const FREQUENT_GUEST_EVENTS = 3;
const REGULARS = 10;

const eventTime = (event) => Date.parse(event.startedAt ?? event.startsAt);

/**
 * The played events (live or ended), oldest first, and those in `range`.
 * An unknown range is the default one.
 */
function periodOf(events, states, now, range) {
  const days = RANGES[range] === undefined ? RANGES[DEFAULT_RANGE] : RANGES[range];
  const played = events
    .filter((e) => (e.status === 'live' || e.status === 'ended') && states[e.id])
    .map((e) => ({ event: e, state: states[e.id], time: eventTime(e) }))
    .filter((e) => !Number.isNaN(e.time))
    .sort((a, b) => a.time - b.time);
  const from = days === null ? -Infinity : now - days * DAY;
  const within = (start, end) => played.filter((e) => e.time >= start && e.time < end);
  return { days, played, from, within, current: within(from, Infinity) };
}

/**
 * The public overall rankings for the homepage: the Dashboard's rankings for
 * `range`, with only what anyone may see (names, Member / Guest and records;
 * no roster ids or dates). `events` is how many events they cover.
 */
export function buildRankings({ events, states, members, now, range = 'all' }) {
  const { played, from, current } = periodOf(events, states, now, range);
  const roster = new Map(members.map((m) => [m.id, m]));
  const { rankings } = peopleOf(played, current, roster, keyFinder(members), now, from);
  return {
    events: current.length,
    min: rankings.min,
    players: rankings.players.map((p) => ({
      name: p.name,
      type: p.type,
      events: p.events,
      games: p.games,
      wins: p.wins,
      losses: p.losses,
      pointsFor: p.pointsFor,
      pointsAgainst: p.pointsAgainst,
      qualified: p.qualified,
    })),
  };
}

/**
 * The same person across events: linked to Members & Guests by `memberId`;
 * players from before that link are matched to the roster by nickname, or
 * else known by their nickname alone.
 */
function keyFinder(members) {
  const byName = new Map(members.map((m) => [m.name.toLowerCase(), m.id]));
  return (player) => {
    const name = player.name.toLowerCase();
    return player.memberId ?? byName.get(name) ?? `name:${name}`;
  };
}

const playedIn = (player) => player.wins + player.losses > 0;

/** Everyone who counts as having come: taking part, or played before leaving. */
const attendees = (state) =>
  Object.values(state.players).filter((p) => isTakingPart(p) || (!p.waitlisted && playedIn(p)));

/**
 * `{ overview, trend, rankings, activity, collections }` for `range` ('30d',
 * '90d' or 'all'), counting live and ended events (drafts and events open for
 * registration haven't been played yet). `states` maps event ids to their
 * game state.
 */
export function buildDashboard({ events, states, members, now, range = DEFAULT_RANGE }) {
  const { days, played, from, within, current } = periodOf(events, states, now, range);
  const roster = new Map(members.map((m) => [m.id, m]));
  const keyOf = keyFinder(members);

  return {
    range,
    overview: {
      ...overviewOf(current, members, keyOf, from, Infinity),
      // The window before, to show the change; All time has nothing before it.
      previous:
        days === null
          ? null
          : overviewOf(within(from - days * DAY, from), members, keyOf, from - days * DAY, from),
    },
    trend: current.map(({ event, state }) => {
      const people = attendees(state);
      const guests = people.filter((p) => typeOf(roster.get(keyOf(p)), p) === 'guest').length;
      return {
        eventId: event.id,
        name: event.name,
        date: new Date(eventTime(event)).toISOString(),
        members: people.length - guests,
        guests,
        capacity: event.capacity,
      };
    }),
    ...withoutAttended(peopleOf(played, current, roster, keyOf, now, from)),
    collections: collectionsOf(current),
  };
}

const typeOf = (person, player) => person?.type ?? player.memberType ?? 'member';

function overviewOf(entries, members, keyOf, from, to) {
  const people = new Set();
  let attendance = 0;
  let matches = 0;
  const durations = [];
  for (const { state } of entries) {
    const here = attendees(state);
    attendance += here.length;
    for (const p of here) people.add(keyOf(p));
    matches += state.matchHistory.length;
    for (const m of state.matchHistory) if (m.durationMs > 0) durations.push(m.durationMs);
  }
  const newGuests = members.filter((m) => {
    const created = Date.parse(m.createdAt);
    return m.type === 'guest' && created >= from && created < to;
  }).length;
  return {
    events: entries.length,
    matches,
    players: people.size,
    avgPlayers: entries.length ? Math.round((attendance / entries.length) * 10) / 10 : 0,
    avgMatchMs: durations.length ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length) : null,
    newGuests,
  };
}

/**
 * Overall rankings and Player activity. Records add up over the range's
 * events; first and last events look at all of history.
 */
function peopleOf(played, current, roster, keyOf, now, from) {
  const people = new Map();
  const personFor = (player) => {
    const key = keyOf(player);
    if (!people.has(key)) {
      const linked = roster.get(key);
      people.set(key, {
        key,
        name: linked?.name ?? player.name,
        type: typeOf(linked, player),
        events: 0,
        games: 0,
        wins: 0,
        losses: 0,
        pointsFor: 0,
        pointsAgainst: 0,
        firstPlayed: null,
        lastPlayed: null,
      });
    }
    return people.get(key);
  };

  const inRange = new Set(current.map((e) => e.event.id));
  for (const { event, state, time } of played) {
    for (const player of attendees(state)) {
      const person = personFor(player);
      person.firstPlayed ??= time;
      person.lastPlayed = time;
      if (!inRange.has(event.id)) continue;
      person.events += 1;
      person.wins += player.wins;
      person.losses += player.losses;
      person.games += player.wins + player.losses;
      person.pointsFor += player.pointsFor;
      person.pointsAgainst += player.pointsAgainst;
    }
  }

  const active = [...people.values()].filter((p) => p.events > 0);
  // Across many events, players need half the games of the most active
  // player (at least 3) to rank by win %; one event's "2 fewer" would be too
  // strict over a season.
  const highest = Math.max(0, ...active.map((p) => p.games));
  const min = Math.max(MIN_RANKED_GAMES, Math.ceil(highest / 2));
  const ranked = rankPlayers(
    active.filter((p) => p.games > 0).map((p) => ({ ...p, id: p.key })),
    { rule: 'percent', min }
  ).map(({ id: _id, ...p }) => ({ ...p, qualified: p.games >= min }));

  const iso = (t) => (t === null ? null : new Date(t).toISOString());
  const summary = (p) => ({ key: p.key, name: p.name, type: p.type, events: p.events, games: p.games, lastPlayed: iso(p.lastPlayed) });
  const byEvents = (a, b) => b.events - a.events || b.games - a.games || a.name.localeCompare(b.name);

  const lapsedBefore = now - LAPSED_DAYS * DAY;
  const lapsedMembers = [...roster.values()]
    .filter((m) => m.type === 'member' && m.active !== false)
    .map((m) => ({ key: m.id, name: m.name, lastPlayed: people.get(m.id)?.lastPlayed ?? null }))
    .filter((m) => m.lastPlayed === null || m.lastPlayed < lapsedBefore)
    // Longest away first; never played at the end.
    .sort((a, b) => (a.lastPlayed ?? Infinity) - (b.lastPlayed ?? Infinity) || a.name.localeCompare(b.name))
    .map((m) => ({ ...m, lastPlayed: iso(m.lastPlayed) }));

  return {
    // Everyone who came in the range, for Members & Guests' totals.
    attended: active,
    rankings: { players: ranked.map(({ firstPlayed: _f, lastPlayed, ...p }) => ({ ...p, lastPlayed: iso(lastPlayed) })), min },
    activity: {
      regulars: active.filter((p) => p.events >= 2).sort(byEvents).slice(0, REGULARS).map(summary),
      frequentGuests: active.filter((p) => p.type === 'guest' && p.events >= FREQUENT_GUEST_EVENTS).sort(byEvents).map(summary),
      lapsedMembers,
      newcomers: active.filter((p) => p.firstPlayed >= from).sort(byEvents).map(summary),
    },
  };
}

const withoutAttended = ({ attended: _attended, ...rest }) => rest;

/**
 * Each person on Members & Guests who has played: their games, events and
 * record across every played event, and when they last played. Keyed by
 * their id; people who've never come aren't included.
 */
export function buildMemberStats({ events, states, members, now }) {
  const { played, from, current } = periodOf(events, states, now, 'all');
  const roster = new Map(members.map((m) => [m.id, m]));
  const { attended } = peopleOf(played, current, roster, keyFinder(members), now, from);
  return Object.fromEntries(
    attended
      .filter((p) => roster.has(p.key))
      .map((p) => [
        p.key,
        {
          games: p.games,
          events: p.events,
          wins: p.wins,
          losses: p.losses,
          lastPlayed: new Date(p.lastPlayed).toISOString(),
        },
      ])
  );
}

/**
 * Expected fees: each ended event's fee times the players who came (see
 * attendees), whether or not they've paid.
 */
function collectionsOf(entries) {
  const rows = entries
    .filter(({ event }) => event.status === 'ended')
    .map(({ event, state }) => {
      const players = attendees(state).length;
      const fee = event.fee > 0 ? event.fee : 0;
      return {
        eventId: event.id,
        name: event.name,
        date: new Date(eventTime(event)).toISOString(),
        fee,
        players,
        expected: Math.round(fee * players * 100) / 100,
      };
    });
  return { events: rows, total: Math.round(rows.reduce((sum, r) => sum + r.expected, 0) * 100) / 100 };
}
