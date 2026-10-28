import { describe, it, expect } from 'vitest';
import { rankPlayers, winRate } from './leaderboard';

const player = (name, wins, losses, pointsFor, pointsAgainst) => ({
  name,
  wins,
  losses,
  pointsFor,
  pointsAgainst,
});

describe('rankPlayers', () => {
  it('ranks by wins first', () => {
    const ranked = rankPlayers([
      player('A', 1, 0, 11, 0),
      player('B', 2, 1, 25, 30),
    ]);
    expect(ranked.map((p) => p.name)).toEqual(['B', 'A']);
  });

  it('breaks ties by point differential, then name', () => {
    const ranked = rankPlayers([
      player('C', 1, 1, 15, 15),
      player('B', 1, 1, 20, 15),
      player('A', 1, 1, 15, 15),
    ]);
    expect(ranked.map((p) => p.name)).toEqual(['B', 'A', 'C']);
  });
});

describe('winRate', () => {
  it('returns 0 for players with no games', () => {
    expect(winRate(player('A', 0, 0, 0, 0))).toBe(0);
  });

  it('returns wins over games played', () => {
    expect(winRate(player('A', 3, 1, 0, 0))).toBe(0.75);
  });
});
