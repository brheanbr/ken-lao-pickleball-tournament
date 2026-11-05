import { describe, it, expect } from 'vitest';
import { joinNames, podiumGroups, podiumPlaces, rankPlayers, standings, winRate } from './leaderboard';

let nextId = 0;
const player = (name, wins, losses, pointsFor, pointsAgainst) => ({
  id: String((nextId += 1)),
  name,
  wins,
  losses,
  pointsFor,
  pointsAgainst,
});
const names = (players) => players.map((p) => p.name);

describe('rankPlayers', () => {
  it('ranks by win %, not total wins', () => {
    const ranked = rankPlayers([player('Ana', 6, 4, 100, 95), player('Ben', 5, 0, 55, 20)]);
    expect(names(ranked)).toEqual(['Ben', 'Ana']);
  });

  it('ranks players with fewer than 3 games below the rest', () => {
    const ranked = rankPlayers([player('Lucky', 1, 0, 11, 2), player('Steady', 3, 1, 42, 35)]);
    expect(names(ranked)).toEqual(['Steady', 'Lucky']);
  });

  it('breaks ties by point difference, then points scored, then name', () => {
    const ranked = rankPlayers([
      player('C', 2, 1, 30, 25),
      player('D', 2, 1, 40, 35),
      player('B', 2, 1, 30, 20),
      player('A', 2, 1, 30, 25),
    ]);
    expect(names(ranked)).toEqual(['B', 'D', 'A', 'C']);
  });
});

describe('podiumPlaces', () => {
  const places = (players) =>
    podiumPlaces(rankPlayers(players)).map((s) => [s.player.name, s.place]);
  const A = () => player('A', 4, 0, 44, 20);
  const B = () => player('B', 3, 1, 40, 30);
  const C = () => player('C', 2, 2, 35, 35);
  const D = () => player('D', 1, 3, 30, 40);

  it('gives the top three their medals when nobody is tied', () => {
    expect(places([A(), B(), C(), D()])).toEqual([
      ['A', 0],
      ['B', 1],
      ['C', 2],
    ]);
  });

  it('shares gold in a tie for 1st, then gives out silver and bronze', () => {
    expect(places([player('Ana', 4, 0, 44, 20), player('Ben', 4, 0, 44, 20), B(), C(), D()])).toEqual([
      ['Ana', 0],
      ['Ben', 0],
      ['B', 1],
      ['C', 2],
    ]);
  });

  it('shares bronze in a tie for 3rd', () => {
    expect(places([A(), B(), C(), player('E', 2, 2, 35, 35), D()])).toEqual([
      ['A', 0],
      ['B', 1],
      ['C', 2],
      ['E', 2],
    ]);
  });

  it('gives no medal to players who have not played yet', () => {
    expect(places([A(), player('New', 0, 0, 0, 0), player('Also new', 0, 0, 0, 0)])).toEqual([['A', 0]]);
    expect(places([player('New', 0, 0, 0, 0)])).toEqual([]);
  });

  it('groups the medals silver, gold, bronze, joining shared names with &', () => {
    const groups = podiumGroups(podiumPlaces(rankPlayers([A(), B(), player('E', 3, 1, 40, 30), C()])));
    expect(groups.map((g) => [g.place, joinNames(g.players)])).toEqual([
      [1, 'B & E'],
      [0, 'A'],
      [2, 'C'],
    ]);
  });
});

describe('standings', () => {
  it('ranks everyone except the excluded, who are listed by name', () => {
    const zed = player('Zed', 5, 0, 55, 10);
    const amy = player('Amy', 5, 0, 55, 12);
    const ben = player('Ben', 1, 4, 30, 50);
    const cy = player('Cy', 3, 2, 45, 40);
    const { ranked, excluded } = standings([zed, amy, ben, cy], new Set([zed.id, amy.id]));
    expect(names(ranked)).toEqual(['Cy', 'Ben']);
    expect(names(excluded)).toEqual(['Amy', 'Zed']);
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
