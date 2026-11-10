// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import MatchHistory from './MatchHistory';

afterEach(cleanup);

const match = (id, extra = {}) => ({
  id,
  courtId: 1,
  courtName: 'Court 1',
  teams: [['Ana', 'Ben'], ['Cy', 'Dee']],
  playerIds: ['1', '2', '3', '4'],
  scores: [11, 7],
  finishedAt: '2026-11-10T10:00:00.000Z',
  ...extra,
});

const matches = [
  match(1, { matchupChangedBy: ['sub-organizer'] }),
  match(2, { originalScores: [11, 9], editedBy: ['organizer', 'owner'] }),
  // Changed before who did it was kept.
  match(3, { originalScores: [11, 2] }),
  match(4, { matchupChangedBy: [] }),
  match(5),
];

describe('MatchHistory changes', () => {
  it('shows the owner who changed each match', () => {
    render(<MatchHistory matches={matches} showChanges />);
    expect(screen.getByText('Matchup changed · Sub-organizer')).toBeTruthy();
    expect(screen.getByText('Score edited · Organizer & Owner')).toBeTruthy();
    expect(screen.getByText('Score edited · unknown')).toBeTruthy();
    expect(screen.getByText('Matchup changed · unknown')).toBeTruthy();
    expect(screen.getAllByText(/changed|edited/)).toHaveLength(4);
  });

  it('shows everyone else only the plain Edited tag', () => {
    render(<MatchHistory matches={matches} />);
    expect(screen.queryByText(/Matchup changed|Score edited/)).toBeNull();
    expect(screen.getAllByText('Edited')).toHaveLength(2);
  });
});
