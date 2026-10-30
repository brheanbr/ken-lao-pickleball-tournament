// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import Court from './Court';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const PLAYERS = ['A', 'B', 'C', 'D'].map((name) => ({ id: name, name, skill: 'Beginner', wins: 0, losses: 0 }));
const court = (startedAt, autoStarted) => ({
  id: 1,
  playerIds: PLAYERS.map((p) => p.id),
  status: 'playing',
  startedAt,
  autoStarted,
  matchedBy: null,
});

const renderCourt = (c) => <Court court={c} players={PLAYERS} queuedPlayers={[]} canEdit={false} />;

describe('Court kickoff', () => {
  it('counts down 3, 2, 1, Play! when the next match auto-starts', () => {
    vi.useFakeTimers();
    const { rerender } = render(renderCourt(court('2026-10-30T10:00:00.000Z', false)));
    expect(screen.queryByRole('status')).toBeNull();

    rerender(renderCourt(court('2026-10-30T10:12:00.000Z', true)));
    const kickoff = () => screen.getByRole('status');
    expect(kickoff().textContent).toContain('Next match starting');
    expect(kickoff().textContent).toContain('3');
    act(() => vi.advanceTimersByTime(1000));
    expect(kickoff().textContent).toContain('2');
    act(() => vi.advanceTimersByTime(1000));
    expect(kickoff().textContent).toContain('1');
    act(() => vi.advanceTimersByTime(1000));
    expect(kickoff().textContent).toContain('Play!');
    act(() => vi.advanceTimersByTime(1000));
    expect(screen.queryByRole('status')).toBeNull();
  });

  it("doesn't count down on opening the page, or for a match started by hand", () => {
    const { rerender } = render(renderCourt(court('2026-10-30T10:00:00.000Z', true)));
    expect(screen.queryByRole('status')).toBeNull();
    rerender(renderCourt(court('2026-10-30T10:12:00.000Z', false)));
    expect(screen.queryByRole('status')).toBeNull();
  });
});
