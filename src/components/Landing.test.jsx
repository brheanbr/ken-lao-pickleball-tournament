// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { initialState } from '../state/tournamentReducer';
import Landing, { daysUntil } from './Landing';

afterEach(cleanup);

const DETAILS = { location: 'Court 5', capacity: 4 };
const results = {
  podium: [
    { name: 'Ava', wins: 4, losses: 0, diff: 18 },
    { name: 'Ben', wins: 3, losses: 1, diff: 9 },
    { name: 'Cy', wins: 2, losses: 2, diff: -1 },
  ],
  players: 8,
  matches: 6,
};
const EVENTS = [
  { ...DETAILS, id: 'live', name: 'Tonight', startsAt: '2026-10-30T18:00', status: 'live' },
  { ...DETAILS, id: 'draft', name: 'Next week', startsAt: '2026-11-06T18:00', status: 'draft' },
  { ...DETAILS, id: 'old', name: 'Two weeks ago', startsAt: '2026-10-16T18:00', status: 'ended', results },
  { ...DETAILS, id: 'quiet', name: 'Last week', startsAt: '2026-10-23T18:00', status: 'ended', results: { podium: [], players: 0, matches: 0 } },
];
const VIEWER = { isOrganizer: false, authPending: false, unlock: () => {}, lock: () => {} };
const ADMIN = { ...VIEWER, isOrganizer: true };
const liveState = {
  ...initialState,
  players: { 1: { id: '1', name: 'Dee', removed: false }, 2: { id: '2', name: 'Eve', removed: true } },
};

function renderLanding(props = {}) {
  const handlers = { onOpen: vi.fn(), onRegister: vi.fn(), onCreate: vi.fn() };
  render(
    <Landing events={EVENTS} liveState={liveState} status="live" organizer={VIEWER} {...handlers} {...props} />
  );
  return handlers;
}

describe('Landing', () => {
  it('features the live event with its open spots', async () => {
    const user = userEvent.setup();
    const { onOpen, onRegister } = renderLanding();
    expect(screen.getByRole('heading', { name: 'Tonight' })).toBeTruthy();
    expect(screen.getByText('1/4 players')).toBeTruthy();
    expect(screen.getByText('3 spots left')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Watch live →' }));
    expect(onOpen).toHaveBeenCalledWith('live');
    await user.click(screen.getByRole('button', { name: 'Register' }));
    expect(onRegister).toHaveBeenCalledWith('live');
  });

  it('shows each past event’s top three, newest event first, and opens it', async () => {
    const user = userEvent.setup();
    const { onOpen } = renderLanding();
    const past = screen.getByRole('region', { name: 'Past events' });
    const months = within(past).getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(months).toEqual(['October 20262 events']);
    const cards = within(past).getAllByRole('button');
    expect(cards.map((c) => c.textContent)).toEqual([
      expect.stringContaining('Last week'),
      expect.stringContaining('Two weeks ago'),
    ]);
    expect(cards[0].textContent).toContain('No matches were recorded.');

    const podium = within(cards[1]).getByLabelText('Top players');
    expect(podium.textContent).toContain('1st: Ava');
    expect(podium.textContent).toContain('2nd: Ben');
    expect(podium.textContent).toContain('3rd: Cy');
    expect(podium.textContent).toContain('4W0L100% wins');
    expect(podium.textContent).toContain('2W2L50% wins');

    await user.click(cards[1]);
    expect(onOpen).toHaveBeenCalledWith('old');
  });

  it('groups past events by month, newest first', () => {
    const november = { ...EVENTS[2], id: 'nov', name: 'November night', startsAt: '2026-11-02T18:00' };
    renderLanding({ events: [...EVENTS, november] });
    const past = screen.getByRole('region', { name: 'Past events' });
    const months = within(past).getAllByRole('region');
    expect(months.map((m) => within(m).getByRole('heading').textContent)).toEqual([
      'November 20261 event',
      'October 20262 events',
    ]);
    expect(within(months[0]).getByText('November night')).toBeTruthy();
  });

  it('shows drafts and New event only to admins', () => {
    renderLanding();
    expect(screen.queryByText('Next week')).toBeNull();
    expect(screen.queryAllByRole('button', { name: 'New event' })).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Admin' })).toBeTruthy();
    cleanup();

    renderLanding({ organizer: ADMIN, onRegister: null, menu: <button>Menu</button> });
    expect(screen.getByRole('heading', { name: 'Open Plays' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Menu' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Logout|Admin/ })).toBeNull();
    expect(screen.getByText('Next week')).toBeTruthy();
    // Beside the title, and floating (shown on phones).
    const buttons = screen.getAllByRole('button', { name: 'New event' });
    expect(buttons.map((b) => b.className)).toEqual(['new-event-button', 'new-event-fab']);
    expect(screen.queryByRole('button', { name: 'Register' })).toBeNull();
  });

  it('hides Live now until an event is on, with the rankings leading the page', () => {
    renderLanding({ events: EVENTS.filter((e) => e.status === 'ended') });
    expect(screen.queryByRole('heading', { name: 'Live now' })).toBeNull();
    const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(headings[0]).toBe('Rankings');
    cleanup();
    renderLanding();
    const order = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(order.slice(0, 2)).toEqual(['Live now', 'Rankings']);
  });

  it('shows the top three on a podium and the rest of the top 15, with a period switch', async () => {
    const user = userEvent.setup();
    const onRankingsRange = vi.fn();
    const player = (name, wins, losses, extra = {}) => ({
      name,
      type: 'member',
      events: 2,
      games: wins + losses,
      wins,
      losses,
      pointsFor: wins * 11,
      pointsAgainst: losses * 11,
      qualified: true,
      ...extra,
    });
    const players = Array.from({ length: 20 }, (_, i) => player(`P${i + 1}`, 20 - i, i));
    renderLanding({ rankings: { events: 3, min: 5, players }, onRankingsRange });
    const podium = screen.getByRole('list', { name: 'Top three' });
    expect(within(podium).getByText('P1')).toBeTruthy();
    // The rest scroll in their own box, under the podium.
    const more = screen.getByRole('region', { name: 'More rankings' });
    expect(within(more).getByRole('list', { name: '4th to 15th' }).children).toHaveLength(12);
    expect(screen.queryByText('P16')).toBeNull();
    expect(screen.getByText(/3 events · ranked by win %/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Weekly' }));
    expect(onRankingsRange).toHaveBeenCalledWith('7d');
  });

  it('says when there are no rankings yet, and while they load', () => {
    renderLanding({ rankings: { events: 0, min: 3, players: [] }, rankingsRange: '7d' });
    expect(screen.getByText('No games played in this period yet.')).toBeTruthy();
    expect(screen.getByText('Top players this week')).toBeTruthy();
    cleanup();
    renderLanding();
    expect(screen.getByText('Loading rankings…')).toBeTruthy();
  });

  it('shows events open for registration in a carousel, soonest first, with Register', async () => {
    const user = userEvent.setup();
    const open = [
      { ...DETAILS, id: 'later', name: 'Later night', startsAt: '2026-11-20T18:00', status: 'open', signups: 4 },
      { ...DETAILS, id: 'soon', name: 'Soon night', startsAt: '2026-11-06T18:00', status: 'open', signups: 1, capacity: 8 },
    ];
    const { onRegister, onOpen } = renderLanding({ events: [...EVENTS, ...open] });
    const carousel = screen.getByRole('region', { name: /Open for registration/ });
    const cards = within(carousel).getAllByRole('listitem');
    expect(cards.map((c) => within(c).getByRole('button', { name: /^(Soon|Later) night$/ }).textContent)).toEqual([
      'Soon night',
      'Later night',
    ]);
    expect(cards[0].textContent).toContain('1/8 signed up');
    expect(cards[0].textContent).toContain('7 spots left');
    expect(within(cards[1]).getByRole('button', { name: 'Join the waitlist for Later night' })).toBeTruthy();

    await user.click(within(cards[0]).getByRole('button', { name: 'Register for Soon night' }));
    expect(onRegister).toHaveBeenCalledWith('soon');
    await user.click(within(cards[0]).getByRole('button', { name: 'Details for Soon night' }));
    expect(onOpen).toHaveBeenCalledWith('soon');
  });

  it('leaves the carousel out when nothing is open for registration', () => {
    renderLanding();
    expect(screen.queryByRole('region', { name: /Open for registration/ })).toBeNull();
  });

  it('says how soon an event is', () => {
    const now = new Date(2026, 9, 30, 21, 0);
    expect(daysUntil('2026-10-30T23:00', now)).toBe('Today');
    expect(daysUntil('2026-10-31T08:00', now)).toBe('Tomorrow');
    expect(daysUntil('2026-11-04T08:00', now)).toBe('In 5 days');
    expect(daysUntil('2026-10-29T08:00', now)).toBe('Date passed');
  });
});
