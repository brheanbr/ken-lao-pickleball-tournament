import { describe, it, expect } from 'vitest';
import { SKILL_LEVELS } from '../constants/skillLevels';
import { initialState, isPending, tournamentReducer } from '../state/tournamentReducer';
import {
  buildMeetings,
  buildPartners,
  findNextMatch,
  gamesPlayed,
  MATCH_MODES,
  pickMode,
  splitIntoTeams,
  turnsTaken,
} from './matchmaking';
import { seededRandom } from './random';

const player = (id, skill, games = 0) => ({
  id,
  name: `P${id}`,
  skill,
  wins: games,
  losses: 0,
});

const ids = (players) => players.map((p) => p.id);

describe('findNextMatch', () => {
  it('returns null when fewer than four players are waiting', () => {
    const queue = [1, 2, 3].map((id) => player(id, 'Beginner'));
    expect(findNextMatch(queue)).toBeNull();
  });

  it('prefers players at the same level when games played are equal', () => {
    const queue = [
      player(1, 'Beginner'),
      player(2, 'Advanced'),
      player(3, 'Beginner'),
      player(4, 'Beginner'),
      player(5, 'Beginner'),
    ];
    expect(ids(findNextMatch(queue))).toEqual([1, 3, 4, 5]);
  });

  it('always includes the player with the fewest games', () => {
    const queue = [
      player(1, 'Beginner', 2),
      player(2, 'Beginner', 2),
      player(3, 'Beginner', 2),
      player(4, 'Beginner', 2),
      player(5, 'Intermediate', 0),
    ];
    expect(ids(findNextMatch(queue))).toContain(5);
  });

  it('chooses players with fewer games over a closer skill match', () => {
    const queue = [
      player(1, 'Advanced', 0),
      player(2, 'Advanced', 0),
      player(3, 'Beginner', 0),
      player(4, 'Beginner', 0),
      player(5, 'Advanced', 1),
      player(6, 'Advanced', 1),
    ];
    const match = findNextMatch(queue);
    expect(ids(match).sort()).toEqual([1, 2, 3, 4]);
  });

  it('balances mixed-level teams by pairing strongest with weakest', () => {
    const queue = [
      player(1, 'Advanced'),
      player(2, 'Advanced'),
      player(3, 'Beginner'),
      player(4, 'Beginner'),
    ];
    const [teamA, teamB] = splitIntoTeams(findNextMatch(queue));
    expect(teamA.map((p) => p.skill).sort()).toEqual(['Advanced', 'Beginner']);
    expect(teamB.map((p) => p.skill).sort()).toEqual(['Advanced', 'Beginner']);
  });
});

describe('splitIntoTeams', () => {
  it('splits four players into two teams of two', () => {
    const [teamA, teamB] = splitIntoTeams([1, 2, 3, 4]);
    expect(teamA).toEqual([1, 2]);
    expect(teamB).toEqual([3, 4]);
  });
});

describe('findNextMatch modes', () => {
  const record = (id, wins, losses, skill = 'Intermediate') => ({
    id,
    name: `P${id}`,
    skill,
    wins,
    losses,
  });

  it('record mode picks the closest win records from the eligible players', () => {
    // Everyone has played 4; the anchor (1) has won all of theirs.
    const queue = [
      record(1, 4, 0),
      record(2, 0, 4),
      record(3, 3, 1),
      record(4, 1, 3),
      record(5, 4, 0),
      record(6, 3, 1),
    ];
    const match = findNextMatch(queue, { mode: 'record' });
    expect(ids(match).sort()).toEqual([1, 3, 5, 6]);
  });

  it('fresh mode avoids players the anchor has already met', () => {
    const queue = [1, 2, 3, 4, 5, 6, 7].map((id) => player(id, 'Beginner'));
    // 1 has already played with or against 2, 3 and 4.
    const meetings = buildMeetings([{ playerIds: [1, 2, 3, 4] }]);
    const match = findNextMatch(queue, { mode: 'fresh', meetings });
    expect(ids(match).sort()).toEqual([1, 5, 6, 7]);
  });

  it('never picks a player with more games over one with fewer, in any mode', () => {
    const queue = [
      player(1, 'Beginner', 0),
      player(2, 'Advanced', 0),
      player(3, 'Beginner', 1),
      player(4, 'Beginner', 1),
      player(5, 'Beginner', 1),
      player(6, 'Beginner', 2),
    ];
    // 1 and 2 have the fewest games, so they always play; the mode only
    // chooses two of 3, 4 and 5. Player 6 is never picked.
    const meetings = buildMeetings([{ playerIds: [1, 3, 2, 4] }]);
    for (const mode of MATCH_MODES) {
      const match = ids(findNextMatch(queue, { mode, meetings }));
      expect(match).toContain(1);
      expect(match).toContain(2);
      expect(match).not.toContain(6);
    }
  });

  it('rotates partners when the teams would be equally balanced', () => {
    const queue = [1, 2, 3, 4].map((id) => player(id, 'Beginner'));
    // 1 and 2 were partners last time, so they are split up.
    const meetings = buildMeetings([{ playerIds: [1, 2, 3, 4] }]);
    const [teamA, teamB] = splitIntoTeams(findNextMatch(queue, { meetings }));
    expect(ids(teamA)).not.toEqual([1, 2]);
    expect(ids(teamB)).not.toEqual([3, 4]);
  });
});

describe('latecomers', () => {
  it("wait their turn instead of jumping ahead to catch up on games", () => {
    // 1–4 have waited longest with 2 games; 7 just arrived with none but is
    // counted level with the queue (an offset of 2).
    const queue = [
      player(1, 'Beginner', 2),
      player(2, 'Beginner', 2),
      player(3, 'Beginner', 2),
      player(4, 'Beginner', 2),
      player(5, 'Beginner', 3),
      { ...player(7, 'Beginner', 0), gamesOffset: 2 },
    ];
    expect(ids(findNextMatch(queue))).toEqual([1, 2, 3, 4]);

    // Without the offset they would play first.
    const unlevelled = queue.map((p) => ({ ...p, gamesOffset: 0 }));
    expect(ids(findNextMatch(unlevelled))).toContain(7);
  });
});

describe('Team-up pairs', () => {
  const partnersOf = (...pairs) => buildPartners(pairs);
  const sideOf = (match, id) => Math.floor(ids(match).indexOf(id) / 2);

  it('keeps a pair together on one side in every mode', () => {
    const queue = [1, 2, 3, 4, 5, 6].map((id) => player(id, id % 2 ? 'Beginner' : 'Advanced'));
    const partners = partnersOf([2, 5]);
    for (const mode of MATCH_MODES) {
      const match = findNextMatch(queue, { mode, partners });
      if (ids(match).includes(2)) {
        expect(ids(match)).toContain(5);
        expect(sideOf(match, 2)).toBe(sideOf(match, 5));
      }
    }
  });

  it('plays a pair against two single players', () => {
    const queue = [1, 2, 3, 4].map((id) => player(id, 'Beginner'));
    const match = findNextMatch(queue, { partners: partnersOf([3, 4]) });
    expect(ids(match)).toEqual([3, 4, 1, 2]);
  });

  it('plays a pair against another pair', () => {
    const queue = [1, 2, 3, 4].map((id) => player(id, 'Beginner'));
    const match = findNextMatch(queue, { partners: partnersOf([1, 3], [2, 4]) });
    expect(ids(match)).toEqual([1, 3, 2, 4]);
  });

  it("doesn't split a pair when only one spot is left; they wait for the next match", () => {
    // 1–3 have the fewest games and must play; the pair 4+5 can't fit beside
    // them, so the next single (6) completes the match.
    const queue = [
      player(1, 'Beginner', 0),
      player(2, 'Beginner', 0),
      player(3, 'Beginner', 0),
      player(4, 'Beginner', 1),
      player(5, 'Beginner', 1),
      player(6, 'Beginner', 1),
    ];
    const match = findNextMatch(queue, { partners: partnersOf([4, 5]) });
    expect(ids(match).sort()).toEqual([1, 2, 3, 6]);
  });

  it('still makes a match when the only way is to include a pair', () => {
    const queue = [1, 2, 3, 4, 5].map((id) => player(id, 'Beginner'));
    // Three singles (1, 2, 3) and one pair (4+5): the pair plays with two of them.
    const match = findNextMatch(queue, { partners: partnersOf([4, 5]) });
    expect(ids(match).slice(0, 2)).toEqual([4, 5]);
    expect(ids(match).slice(2)).toEqual([1, 2]);
  });
});

describe('pickMode', () => {
  it('splits rolls in proportion to the weights', () => {
    expect(pickMode(0, [80, 10, 10])).toBe('games');
    expect(pickMode(0.79, [80, 10, 10])).toBe('games');
    expect(pickMode(0.8, [80, 10, 10])).toBe('record');
    expect(pickMode(0.89, [80, 10, 10])).toBe('record');
    expect(pickMode(0.9, [80, 10, 10])).toBe('fresh');
    expect(pickMode(0.9999, [80, 10, 10])).toBe('fresh');
  });

  it('never picks a mode with zero weight', () => {
    for (const roll of [0, 0.5, 0.9999]) {
      expect(pickMode(roll, [0, 0, 1])).toBe('fresh');
      expect(pickMode(roll, [1, 0, 0])).toBe('games');
    }
  });
});

describe('matchmaking over a long session', () => {
  // 12 players on 2 courts. The server's seeds come from a fixed generator,
  // so the run is the same every time.
  function simulate(weights, matches = 300) {
    const rng = seededRandom(42);
    const seed = () => Math.floor(rng() * 2 ** 32);
    const act = (state, action) => tournamentReducer(state, { ...action, match: { seed: seed(), weights } });

    let state = initialState;
    for (let i = 1; i <= 12; i++) {
      state = act(state, {
        type: 'ADD_PLAYER',
        player: { id: String(i), name: `P${i}`, skill: SKILL_LEVELS[i % 3] },
      });
    }

    const modes = { games: 0, record: 0, fresh: 0 };
    // Matches finish in the order they started, as they roughly do on court.
    const inPlay = [];
    let maxGap = 0;
    while (state.matchHistory.length < matches) {
      for (const court of state.courts.filter(isPending)) {
        modes[court.matchedBy] += 1;
        state = act(state, { type: 'START_MATCH', courtId: court.id, startedAt: 'x' });
        inPlay.push(court.id);
      }
      const loser = Math.floor(rng() * 11);
      const scores = rng() < 0.5 ? [11, loser] : [loser, 11];
      state = act(state, { type: 'FINISH_MATCH', courtId: inPlay.shift(), scores, finishedAt: 'y' });

      const games = Object.values(state.players).map((p) => p.wins + p.losses);
      maxGap = Math.max(maxGap, Math.max(...games) - Math.min(...games));
    }

    // How often a partnership repeats one that has happened before.
    const seen = new Set();
    let repeats = 0;
    for (const { playerIds: [a1, a2, b1, b2] } of state.matchHistory) {
      for (const pair of [[a1, a2], [b1, b2]]) {
        const key = pair.sort().join('|');
        if (seen.has(key)) repeats += 1;
        seen.add(key);
      }
    }
    const total = modes.games + modes.record + modes.fresh;
    return { modes, total, maxGap, repeatPartnerRate: repeats / (matches * 2) };
  }

  it('uses each rule about as often as the weights say', () => {
    const { modes, total } = simulate([80, 10, 10]);
    expect(modes.games / total).toBeCloseTo(0.8, 1);
    expect(Math.abs(modes.record / total - 0.1)).toBeLessThan(0.04);
    expect(Math.abs(modes.fresh / total - 0.1)).toBeLessThan(0.04);
  });

  it('keeps everyone within one game of each other, whatever rule is used', () => {
    for (const weights of [[80, 10, 10], [0, 100, 0], [0, 0, 100]]) {
      expect(simulate(weights).maxGap).toBeLessThanOrEqual(1);
    }
  });

  it('repeats partnerships less as the fresh-opponents rule is used more', () => {
    // 12 players make only 66 possible partnerships, so over long sessions
    // repeats are unavoidable; 60 matches (120 partnerships) leaves room to
    // avoid them.
    const gamesOnly = simulate([100, 0, 0], 60).repeatPartnerRate;
    const mixed = simulate([80, 10, 10], 60).repeatPartnerRate;
    const freshOnly = simulate([0, 0, 100], 60).repeatPartnerRate;
    expect(mixed).toBeLessThan(gamesOnly);
    expect(freshOnly).toBeLessThan(mixed);
  });

  it('gives a latecomer no catch-up streak', () => {
    const rng = seededRandom(7);
    const act = (state, action) =>
      tournamentReducer(state, {
        ...action,
        match: { seed: Math.floor(rng() * 2 ** 32), weights: [80, 10, 10] },
      });
    const inPlay = [];
    const playMatches = (state, count) => {
      const target = state.matchHistory.length + count;
      while (state.matchHistory.length < target) {
        for (const court of state.courts.filter(isPending)) {
          state = act(state, { type: 'START_MATCH', courtId: court.id, startedAt: 'x' });
          inPlay.push(court.id);
        }
        state = act(state, { type: 'FINISH_MATCH', courtId: inPlay.shift(), scores: [11, 5], finishedAt: 'y' });
        const turns = Object.values(state.players).map(turnsTaken);
        expect(Math.max(...turns) - Math.min(...turns)).toBeLessThanOrEqual(1);
      }
      return state;
    };

    // 8 players on 2 courts, then one more arrives after 20 matches.
    let state = initialState;
    for (let i = 1; i <= 8; i++) {
      state = act(state, { type: 'ADD_PLAYER', player: { id: String(i), name: `P${i}`, skill: 'Beginner' } });
    }
    state = playMatches(state, 20);
    const before = Object.fromEntries(Object.values(state.players).map((p) => [p.id, gamesPlayed(p)]));
    state = act(state, { type: 'ADD_PLAYER', player: { id: 'late', name: 'Late', skill: 'Beginner' } });
    state = playMatches(state, 20);

    const gained = (p) => gamesPlayed(p) - (before[p.id] ?? 0);
    const others = Object.values(state.players).filter((p) => p.id !== 'late').map(gained);
    // Over the same stretch, the latecomer plays no more than anyone else did.
    expect(gained(state.players.late)).toBeLessThanOrEqual(Math.max(...others));
  });

  it('keeps Team-up pairs together and turns fair over a long session', () => {
    const rng = seededRandom(11);
    const act = (state, action) =>
      tournamentReducer(state, {
        ...action,
        match: { seed: Math.floor(rng() * 2 ** 32), weights: [80, 10, 10] },
      });

    // 12 players on 2 courts; 1+2 and 3+4 team up before play starts.
    let state = initialState;
    for (const id of ['1', '2', '3', '4']) {
      state = act(state, { type: 'ADD_PLAYER', player: { id, name: `P${id}`, skill: SKILL_LEVELS[Number(id) % 3] } });
      state = act(state, { type: 'HOLD_PLAYER', playerId: id });
    }
    state = act(state, { type: 'TEAM_UP', playerIds: ['1', '2'] });
    state = act(state, { type: 'TEAM_UP', playerIds: ['3', '4'] });
    for (let i = 5; i <= 12; i++) {
      state = act(state, { type: 'ADD_PLAYER', player: { id: String(i), name: `P${i}`, skill: SKILL_LEVELS[i % 3] } });
    }

    const inPlay = [];
    let maxGap = 0;
    while (state.matchHistory.length < 200) {
      for (const court of state.courts.filter(isPending)) {
        state = act(state, { type: 'START_MATCH', courtId: court.id, startedAt: 'x' });
        inPlay.push(court.id);
      }
      state = act(state, { type: 'FINISH_MATCH', courtId: inPlay.shift(), scores: [11, 7], finishedAt: 'y' });
      const turns = Object.values(state.players).map(turnsTaken);
      maxGap = Math.max(maxGap, Math.max(...turns) - Math.min(...turns));
    }

    // Partners were on the same side of every match they played.
    for (const { playerIds } of state.matchHistory) {
      for (const [a, b] of [['1', '2'], ['3', '4']]) {
        if (playerIds.includes(a)) {
          expect(Math.floor(playerIds.indexOf(a) / 2)).toBe(Math.floor(playerIds.indexOf(b) / 2));
        }
      }
    }
    expect(maxGap).toBeLessThanOrEqual(1);
  });
});

