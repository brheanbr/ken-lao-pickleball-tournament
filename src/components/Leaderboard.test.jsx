// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import Leaderboard from './Leaderboard';

afterEach(cleanup);

const player = (id, name, wins, losses) => ({
  id,
  name,
  skill: 'Intermediate',
  wins,
  losses,
  pointsFor: wins * 11,
  pointsAgainst: losses * 7,
});
// Eric won all 6 of his games; Macky and Zed played 9.
const players = [player('1', 'Eric', 6, 0), player('2', 'Macky', 8, 1), player('3', 'Zed', 7, 2)];
const order = () => [...document.querySelectorAll('.name-text')].map((n) => n.textContent);

describe('Leaderboard ranking settings', () => {
  it('with Auto, tags and drops a player 2+ games behind the most played', () => {
    render(<Leaderboard players={players} ranking={{ rule: 'percent', minGames: 'auto' }} />);
    expect(order()).toEqual(['Macky', 'Zed', 'Eric']);
    expect(screen.getByText('<7 games')).toBeTruthy();
    expect(screen.getByText(/need 7 games \(2 fewer than the most played\)/)).toBeTruthy();
  });

  it('ranks by wins with Most wins, without the games tag', () => {
    render(<Leaderboard players={players} ranking={{ rule: 'wins', minGames: 'auto' }} />);
    expect(order()).toEqual(['Macky', 'Zed', 'Eric']);
    expect(screen.queryByText(/games$/)).toBeNull();
    expect(screen.getByText(/Ranked by wins/)).toBeTruthy();
  });

  it('keeps the old rule for events without settings', () => {
    render(<Leaderboard players={players} />);
    expect(order()).toEqual(['Eric', 'Macky', 'Zed']);
  });
});
