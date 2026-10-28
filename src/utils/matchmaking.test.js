import { describe, it, expect } from 'vitest';
import { findNextMatch, splitIntoTeams } from './matchmaking';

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
