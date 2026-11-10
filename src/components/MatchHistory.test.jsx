// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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
  it('opens what changed when the owner taps a badge', async () => {
    const user = userEvent.setup();
    const changed = match(6, {
      teams: [['Ana', 'Ben'], ['Cy', 'Eve']],
      scores: [9, 11],
      matchupChangedBy: ['sub-organizer'],
      matchupChanges: [
        { by: 'sub-organizer', at: null, from: ['Ana', 'Ben', 'Cy', 'Dee'], to: ['Ana', 'Ben', 'Cy', 'Eve'] },
      ],
      originalScores: [11, 7],
      editedBy: ['organizer'],
      scoreEdits: [{ by: 'organizer', at: null, from: [11, 7], to: [9, 11] }],
    });
    render(<MatchHistory matches={[changed]} showChanges />);
    await user.click(screen.getByRole('button', { name: 'Matchup changed · Sub-organizer' }));
    const dialog = screen.getByRole('dialog', { name: 'Changes to match 6' });
    const matchup = within(dialog).getByRole('region', { name: 'Matchup changes' });
    expect(matchup.textContent).toContain('Ana & Ben vs Cy & Dee');
    expect(matchup.textContent).toContain('Ana & Ben vs Cy & Eve');
    expect(within(matchup).getByText('Out: Dee')).toBeTruthy();
    expect(within(matchup).getByText('In: Eve')).toBeTruthy();
    const scores = within(dialog).getByRole('region', { name: 'Score edits' });
    expect(scores.textContent).toMatch(/Organizer.*11 – 7.*9 – 11/);

    await user.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('says what is known about changes from before details were kept', async () => {
    const user = userEvent.setup();
    render(<MatchHistory matches={[match(1, { matchupChangedBy: [], originalScores: [11, 2] })]} showChanges />);
    await user.click(screen.getByRole('button', { name: 'Score edited · unknown' }));
    expect(screen.getByText(/before wasn.t recorded yet/)).toBeTruthy();
    expect(screen.getByText(/First recorded as 11 – 2, now 11 – 7/)).toBeTruthy();
  });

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
