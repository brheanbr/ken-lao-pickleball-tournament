// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import DashboardPage from './DashboardPage';

afterEach(cleanup);

const player = (key, name, record, extra = {}) => ({
  key,
  name,
  type: 'member',
  events: 2,
  pointsFor: 0,
  pointsAgainst: 0,
  qualified: true,
  lastPlayed: '2026-12-01T10:00:00.000Z',
  ...record,
  ...extra,
});

const DATA = {
  range: '30d',
  overview: {
    events: 2,
    matches: 30,
    players: 12,
    avgPlayers: 10.5,
    avgMatchMs: 15 * 60_000,
    newGuests: 3,
    previous: { events: 1, matches: 20, players: 12, avgPlayers: 10, avgMatchMs: 12 * 60_000, newGuests: 0 },
  },
  trend: [
    { eventId: 'e1', name: 'Friday Play', date: '2026-11-28T10:00:00.000Z', members: 8, guests: 2, capacity: 16 },
    { eventId: 'e2', name: 'Sunday Play', date: '2026-12-06T10:00:00.000Z', members: 9, guests: 2, capacity: 16 },
  ],
  rankings: {
    min: 4,
    players: [
      player('m1', 'Macky', { games: 9, wins: 8, losses: 1, pointsFor: 95, pointsAgainst: 58 }),
      player('z', 'Zed', { games: 9, wins: 7, losses: 2 }),
      player('e', 'Eric', { games: 3, wins: 3, losses: 0, events: 1 }, { qualified: false, type: 'guest' }),
    ],
  },
  activity: {
    regulars: [{ key: 'm1', name: 'Macky', type: 'member', events: 2, games: 9 }],
    frequentGuests: [],
    lapsedMembers: [{ key: 'o', name: 'Oldie', lastPlayed: null }],
    newcomers: [{ key: 'e', name: 'Eric', type: 'guest', events: 1, games: 3 }],
  },
  collections: {
    events: [{ eventId: 'e1', name: 'Friday Play', date: '2026-11-28T10:00:00.000Z', fee: 150, players: 10, expected: 1500 }],
    total: 1500,
  },
};

function setup(props = {}) {
  const handlers = { onRange: vi.fn(), onOpenEvent: vi.fn(), onOpenPlays: vi.fn(), onMembers: vi.fn() };
  render(<DashboardPage range="30d" data={DATA} {...handlers} {...props} />);
  return { ...handlers, user: userEvent.setup() };
}

describe('DashboardPage', () => {
  it('shows the overview with the change from the previous period', () => {
    setup();
    const tiles = screen.getByRole('region', { name: 'Overview' });
    expect(within(tiles).getByText('10.5')).toBeTruthy();
    expect(within(tiles).getByText('15 min')).toBeTruthy();
    expect(within(tiles).getByText(/\+50% vs previous 30 days/)).toBeTruthy();
    // New guests had none before, so there's nothing to compare with.
    expect(within(tiles).getAllByText('New this period')).toHaveLength(1);
  });

  it('shows New faces only for a recent range', () => {
    setup();
    expect(screen.getByText('New faces')).toBeTruthy();
    cleanup();
    setup({ range: 'all' });
    expect(screen.queryByText('New faces')).toBeNull();
  });

  it('switches the time range', async () => {
    const { user, onRange } = setup();
    await user.click(screen.getByRole('button', { name: 'All time' }));
    expect(onRange).toHaveBeenCalledWith('all');
  });

  it('opens an event from its attendance bar, and shows the chart as a table', async () => {
    const { user, onOpenEvent } = setup();
    await user.click(screen.getByRole('button', { name: /Sunday Play.*11 players \(9 members, 2 guests\)/ }));
    expect(onOpenEvent).toHaveBeenCalledWith('e2');
    await user.click(screen.getByRole('button', { name: 'Show as table' }));
    const attendance = screen.getByRole('region', { name: 'Attendance' });
    expect(within(attendance).getByRole('cell', { name: '11' })).toBeTruthy();
  });

  it('ranks players overall, tags too few games, and sorts by a column', async () => {
    const { user } = setup();
    const rankings = screen.getByRole('region', { name: /Overall rankings/ });
    const names = () => within(rankings).getAllByRole('row').slice(1).map((r) => r.cells[1].textContent);
    expect(names()[0]).toMatch(/^Macky/);
    expect(within(rankings).getByText('<4 games')).toBeTruthy();
    await user.click(within(rankings).getByRole('button', { name: 'Win %' }));
    expect(names()[0]).toMatch(/^Eric/);
  });

  it('lists player activity and expected collections', () => {
    setup();
    expect(screen.getByText('Never played')).toBeTruthy();
    expect(screen.getByText('No guest has come to 3+ events.')).toBeTruthy();
    const collections = screen.getByRole('region', { name: 'Collections' });
    expect(within(collections).getAllByText('₱1,500').length).toBeGreaterThan(0);
    expect(within(collections).getByText(/doesn.t track who\s+actually paid/)).toBeTruthy();
  });

  it('says when there is nothing yet, and while loading', async () => {
    const empty = { ...DATA, overview: { ...DATA.overview, events: 0 } };
    const { user, onOpenPlays } = setup({ data: empty });
    await user.click(screen.getByRole('button', { name: 'Go to Open Plays' }));
    expect(onOpenPlays).toHaveBeenCalled();
    cleanup();
    setup({ data: null });
    expect(screen.getByText('Loading dashboard…')).toBeTruthy();
  });
});
