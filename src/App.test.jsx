// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from './App';

async function addPlayer(user, name) {
  await user.type(screen.getByLabelText('Player name'), name);
  await user.click(screen.getByRole('button', { name: 'Add to Queue' }));
}

describe('App', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  // Vitest globals are off, so Testing Library can't clean up on its own.
  afterEach(cleanup);

  it('clears the court and calls up the next matchup after a result is recorded', async () => {
    const user = userEvent.setup();
    render(<App />);

    for (const name of ['P1', 'P2', 'P3', 'P4', 'P5']) {
      await addPlayer(user, name);
    }

    // The first matchup is called up and starts when the organizer says so.
    expect(screen.getByText('Next up')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Start Match' }));

    await user.type(screen.getByLabelText('Score for P1 & P2'), '11');
    await user.type(screen.getByLabelText('Score for P3 & P4'), '7');
    await user.click(screen.getByRole('button', { name: 'Record Result' }));

    // Nothing is saved until the organizer confirms.
    const dialog = screen.getByRole('dialog', { name: 'Record this result?' });
    expect(screen.getByLabelText('Score for P1 & P2')).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: 'Confirm' }));

    // The finished players are cleared and the next matchup is shown, waiting
    // to start. P5 waited longest with the fewest games, so they lead it.
    expect(screen.queryByLabelText('Score for P1 & P2')).toBeNull();
    expect(screen.getByText('Next up')).toBeTruthy();
    expect(screen.getByText('P5 & P1')).toBeTruthy();
    expect(screen.getByText('P2 & P3')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Start Match' })).toBeTruthy();

    const queue = screen.getByRole('heading', { name: /Up Next/ }).parentElement;
    expect(within(queue).getByText('P4')).toBeTruthy();
    expect(screen.getByText(/Match 1 · Court 1/)).toBeTruthy();
  });

  it('keeps the match going when the result is cancelled', async () => {
    const user = userEvent.setup();
    render(<App />);

    for (const name of ['P1', 'P2', 'P3', 'P4']) {
      await addPlayer(user, name);
    }
    await user.click(screen.getByRole('button', { name: 'Start Match' }));
    await user.type(screen.getByLabelText('Score for P1 & P2'), '11');
    await user.type(screen.getByLabelText('Score for P3 & P4'), '7');
    await user.click(screen.getByRole('button', { name: 'Record Result' }));
    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByLabelText('Score for P1 & P2').value).toBe('11');
    expect(screen.getByText('No matches played yet.')).toBeTruthy();
  });
});
