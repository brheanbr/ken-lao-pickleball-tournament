// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { useReducer } from 'react';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { tournamentReducer, initialState } from '../state/tournamentReducer';
import TournamentView from './TournamentView';

// Runs the view against a local reducer in place of the live server.
function LocalEvent({ canEdit = true, initial = initialState }) {
  const [state, dispatch] = useReducer(tournamentReducer, initial);
  return <TournamentView state={state} dispatch={dispatch} canEdit={canEdit} />;
}

async function addPlayer(user, name) {
  await user.type(screen.getByLabelText('Player name'), name);
  await user.click(screen.getByRole('button', { name: 'Add to Queue' }));
}

describe('TournamentView', () => {
  // Vitest globals are off, so Testing Library can't clean up on its own.
  afterEach(cleanup);

  it('clears the court and calls up the next matchup after a result is recorded', async () => {
    const user = userEvent.setup();
    render(<LocalEvent />);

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
    render(<LocalEvent />);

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

  it('shows viewers the event without any controls', () => {
    let state = initialState;
    for (const id of ['1', '2', '3', '4', '5']) {
      state = tournamentReducer(state, {
        type: 'ADD_PLAYER',
        player: { id, name: `P${id}`, skill: 'Beginner' },
      });
    }
    state = tournamentReducer(state, {
      type: 'START_MATCH',
      courtId: 1,
      startedAt: new Date().toISOString(),
    });
    render(<LocalEvent canEdit={false} initial={state} />);

    // The event is visible...
    expect(screen.getByText('P1 & P2')).toBeTruthy();
    expect(screen.getByLabelText('Time in play')).toBeTruthy();
    // ...but nothing that changes it.
    expect(screen.queryByLabelText('Player name')).toBeNull();
    expect(screen.queryByLabelText('Score for P1 & P2')).toBeNull();
    for (const name of [/Reset Event/, /Add Court/, /Start Match/, /Remove/, /Hold/, /Change matchup/]) {
      expect(screen.queryByRole('button', { name })).toBeNull();
    }
  });

  it('asks before removing a player, and keeps their record marked Out', async () => {
    const user = userEvent.setup();
    render(<LocalEvent />);
    await addPlayer(user, 'Gwen');

    await user.click(screen.getByRole('button', { name: 'Remove Gwen' }));
    const dialog = screen.getByRole('dialog', { name: 'Remove Gwen?' });
    expect(within(dialog).getByText(/leaves the event for good/)).toBeTruthy();

    // Cancel keeps them.
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('button', { name: 'Remove Gwen' })).toBeTruthy();

    // Confirming removes them.
    await user.click(screen.getByRole('button', { name: 'Remove Gwen' }));
    await user.click(screen.getByRole('button', { name: 'Remove player' }));
    expect(screen.queryByRole('button', { name: 'Remove Gwen' })).toBeNull();
    expect(screen.getByText('No players waiting.')).toBeTruthy();
    // Still on the leaderboard, marked Out.
    const leaderboard = screen.getByRole('table');
    expect(within(leaderboard).getByText('Gwen')).toBeTruthy();
    // (Rendered twice: beside the name, and in the phone-only second line.)
    expect(within(leaderboard).getAllByText('Out').length).toBeGreaterThan(0);
  });

  it('holds a player and puts them back in the queue', async () => {
    const user = userEvent.setup();
    render(<LocalEvent />);
    await addPlayer(user, 'Gwen');
    await addPlayer(user, 'Frank');

    const onHold = () => screen.getByRole('heading', { name: /On Hold/ }).parentElement;
    const upNext = () => screen.getByRole('heading', { name: /Up Next/ }).parentElement;
    expect(within(onHold()).getByText('No players on hold.')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Hold Gwen' }));
    expect(within(onHold()).getByText('Gwen')).toBeTruthy();
    expect(within(upNext()).queryByText('Gwen')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Put Gwen back in the queue' }));
    expect(within(onHold()).getByText('No players on hold.')).toBeTruthy();
    // Back at the end of the line.
    const names = within(upNext()).getAllByText(/^(Gwen|Frank)$/).map((e) => e.textContent);
    expect(names).toEqual(['Frank', 'Gwen']);
  });

  it('shows viewers the hold list without buttons, and only when someone is on it', () => {
    let state = initialState;
    for (const id of ['1', '2']) {
      state = tournamentReducer(state, {
        type: 'ADD_PLAYER',
        player: { id, name: `P${id}`, skill: 'Beginner' },
      });
    }
    const { unmount } = render(<LocalEvent canEdit={false} initial={state} />);
    expect(screen.queryByRole('heading', { name: /On Hold/ })).toBeNull();
    unmount();

    state = tournamentReducer(state, { type: 'HOLD_PLAYER', playerId: '1' });
    render(<LocalEvent canEdit={false} initial={state} />);
    expect(screen.getByRole('heading', { name: /On Hold/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /back in the queue/ })).toBeNull();
  });

  it('teams up two held players, shows who is partnered, and undoes it', async () => {
    const user = userEvent.setup();
    render(<LocalEvent />);
    await addPlayer(user, 'Gwen');
    await addPlayer(user, 'Frank');

    const panel = (name) => screen.getByRole('heading', { name }).parentElement;
    const teamUp = async () => {
      await user.click(screen.getByRole('button', { name: /Team up/ }));
      const dialog = screen.getByRole('dialog', { name: 'Team up two players' });
      await user.selectOptions(within(dialog).getByLabelText('Player 1'), 'Gwen · Beginner');
      await user.selectOptions(within(dialog).getByLabelText('Player 2'), 'Frank · Beginner');
      await user.click(within(dialog).getByRole('button', { name: 'Team up' }));
    };

    // Only players on hold can team up.
    expect(screen.getByRole('button', { name: /Team up/ }).disabled).toBe(true);
    await user.click(screen.getByRole('button', { name: 'Hold Gwen' }));
    await user.click(screen.getByRole('button', { name: 'Hold Frank' }));
    await teamUp();

    // They're back in Up Next together, marked as partners.
    expect(within(panel(/Up Next/)).getByText('🤝 Team-up with Frank')).toBeTruthy();
    expect(within(panel(/Up Next/)).getByText('🤝 Team-up with Gwen')).toBeTruthy();

    // Holding one holds both; there the Team-up can be cancelled.
    await user.click(screen.getByRole('button', { name: 'Hold Gwen' }));
    expect(within(panel(/On Hold/)).getByText('🤝 Team-up with Frank')).toBeTruthy();
    expect(within(panel(/Up Next/)).getByText('No players waiting.')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: "Cancel Gwen and Frank's Team-up" }));
    expect(screen.queryByText(/Team-up with/)).toBeNull();

    // Team up again; once called up, the court marks the pair.
    await teamUp();
    await addPlayer(user, 'Kat');
    await addPlayer(user, 'Leo');
    const courts = screen.getByRole('heading', { name: 'Courts' }).parentElement;
    expect(within(courts).getByText('Gwen & Frank')).toBeTruthy();
    expect(within(courts).getByText('🤝 Team-up')).toBeTruthy();
  });

  it('shows viewers who is teamed up, without the Team-up controls', () => {
    let state = initialState;
    for (const id of ['1', '2', '3']) {
      state = tournamentReducer(state, {
        type: 'ADD_PLAYER',
        player: { id, name: `P${id}`, skill: 'Beginner' },
      });
      state = tournamentReducer(state, { type: 'HOLD_PLAYER', playerId: id });
    }
    state = tournamentReducer(state, { type: 'TEAM_UP', playerIds: ['1', '2'] });
    render(<LocalEvent canEdit={false} initial={state} />);

    expect(screen.getByText('🤝 Team-up with P2')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Team up/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Cancel/ })).toBeNull();
  });

  it('searches the On Hold list by name', async () => {
    const user = userEvent.setup();
    render(<LocalEvent />);
    for (const name of ['Gwen', 'Frank', 'Gwendolyn']) {
      await addPlayer(user, name);
      await user.click(screen.getByRole('button', { name: `Hold ${name}` }));
    }
    const onHold = screen.getByRole('heading', { name: /On Hold/ }).parentElement;
    const names = () => within(onHold).queryAllByText(/^(Gwen|Frank|Gwendolyn)$/).map((e) => e.textContent);

    await user.type(within(onHold).getByLabelText('Search players on hold'), 'gwen');
    expect(names()).toEqual(['Gwen', 'Gwendolyn']);

    await user.clear(within(onHold).getByLabelText('Search players on hold'));
    await user.type(within(onHold).getByLabelText('Search players on hold'), 'zed');
    expect(names()).toEqual([]);
    expect(within(onHold).getByText(/No one on hold matches/)).toBeTruthy();
  });

  it('marks Team-up pairs in Match History', async () => {
    const add = (state, id) =>
      tournamentReducer(state, { type: 'ADD_PLAYER', player: { id, name: `P${id}`, skill: 'Beginner' } });
    // 1 and 2 team up before anyone else arrives; 3 and 4 complete the match.
    let state = add(add(initialState, '1'), '2');
    for (const id of ['1', '2']) state = tournamentReducer(state, { type: 'HOLD_PLAYER', playerId: id });
    state = tournamentReducer(state, { type: 'TEAM_UP', playerIds: ['1', '2'] });
    state = add(add(state, '3'), '4');
    state = tournamentReducer(state, { type: 'START_MATCH', courtId: 1, startedAt: new Date().toISOString() });
    state = tournamentReducer(state, {
      type: 'FINISH_MATCH',
      courtId: 1,
      scores: [11, 5],
      finishedAt: new Date().toISOString(),
    });
    expect(state.matchHistory[0].teamUp).toEqual([true, false]);

    render(<LocalEvent canEdit={false} initial={state} />);
    const history = screen.getByRole('heading', { name: /Match History/ }).parentElement;
    expect(within(history).getAllByText('🤝 Team-up')).toHaveLength(1);
  });
});

