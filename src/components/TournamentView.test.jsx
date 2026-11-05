// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { useReducer } from 'react';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { tournamentReducer, initialState } from '../state/tournamentReducer';
import TournamentView from './TournamentView';
import { resultsFileName } from './ResultsShowcase';

// Drawing the results as a picture needs a real browser.
vi.mock('html-to-image', () => ({ toPng: vi.fn(async () => 'data:image/png;base64,AAAA') }));

// Runs the view against a local reducer in place of the live server.
function LocalEvent({ canEdit = true, initial = initialState }) {
  const [state, dispatch] = useReducer(tournamentReducer, initial);
  return <TournamentView state={state} dispatch={dispatch} canEdit={canEdit} />;
}

// Adds a player, who starts On Hold, then puts them in the queue.
async function addPlayer(user, name) {
  await user.type(screen.getByLabelText('Player name'), name);
  await user.click(screen.getByRole('button', { name: 'Add Player' }));
  await user.click(screen.getByRole('button', { name: `Put ${name} back in the queue` }));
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

    const queue = screen.getByRole('heading', { name: /Up Next/ }).closest('section');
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

  it('starts new players On Hold, for the organizer to put in the queue', async () => {
    const user = userEvent.setup();
    render(<LocalEvent />);
    const onHold = () => screen.getByRole('heading', { name: /On Hold/ }).closest('section');
    const upNext = () => screen.getByRole('heading', { name: /Up Next/ }).closest('section');
    for (const name of ['Gwen', 'Frank', 'Kat']) {
      await user.type(screen.getByLabelText('Player name'), name);
      await user.click(screen.getByRole('button', { name: 'Add Player' }));
    }
    expect(within(onHold()).getByText('Gwen')).toBeTruthy();
    expect(within(upNext()).getByText('No players waiting.')).toBeTruthy();
    expect(within(upNext()).getByRole('button', { name: '3 on hold ↓' })).toBeTruthy();

    await user.click(within(onHold()).getByRole('button', { name: 'All back in' }));
    expect(within(onHold()).getByText('No players on hold.')).toBeTruthy();
    const names = within(upNext()).getAllByText(/^(Gwen|Frank|Kat)$/).map((e) => e.textContent);
    expect(names).toEqual(['Gwen', 'Frank', 'Kat']);
  });

  it('holds a player and puts them back in the queue', async () => {
    const user = userEvent.setup();
    render(<LocalEvent />);
    await addPlayer(user, 'Gwen');
    await addPlayer(user, 'Frank');

    const onHold = () => screen.getByRole('heading', { name: /On Hold/ }).parentElement;
    const upNext = () => screen.getByRole('heading', { name: /Up Next/ }).closest('section');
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

    const panel = (name) => screen.getByRole('heading', { name }).closest('section');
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
    const courts = screen.getByRole('heading', { name: 'Courts' }).closest('section');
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

  it('tags guests in every panel', async () => {
    const user = userEvent.setup();
    let state = initialState;
    for (const [id, memberType] of [['1', 'guest'], ['2', 'member'], ['3', undefined], ['4', undefined], ['5', 'guest']]) {
      state = tournamentReducer(state, {
        type: 'ADD_PLAYER',
        player: { id, name: `P${id}`, skill: 'Beginner', memberType },
      });
    }
    render(<LocalEvent initial={state} />);
    const panel = (name) => screen.getByRole('heading', { name }).closest('section');
    const guestTags = (el) => within(el).queryAllByText('Guest').length;

    // P1 is on court 1, P5 waits in Up Next; both show on the leaderboard.
    expect(guestTags(panel('Courts'))).toBe(1);
    expect(guestTags(panel(/Up Next/))).toBeGreaterThan(0);
    expect(guestTags(panel('Leaderboard'))).toBe(2);
    expect(within(panel('Leaderboard')).getByText('P2').parentElement.textContent).not.toContain('Member');

    await user.click(screen.getByRole('button', { name: 'Start Match' }));
    const [scoreA, scoreB] = screen.getAllByLabelText(/^Score for/);
    await user.type(scoreA, '11');
    await user.type(scoreB, '7');
    await user.click(screen.getByRole('button', { name: 'Record Result' }));
    const dialog = screen.getByRole('dialog', { name: 'Record this result?' });
    await user.click(within(dialog).getByRole('button', { name: 'Confirm' }));
    expect(guestTags(panel(/^Match History/))).toBe(1);
  });

  it('lets admins turn on auto-start, which starts the next match after a result', async () => {
    const user = userEvent.setup();
    render(<LocalEvent />);
    for (const name of ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8', 'P9']) await addPlayer(user, name);

    await user.click(screen.getByRole('switch', { name: 'Auto-start next match' }));
    expect(screen.getByText(/starts as soon as its result is recorded/)).toBeTruthy();

    const court1 = screen.getByRole('heading', { name: 'Court 1' }).closest('.court');
    await user.click(within(court1).getByRole('button', { name: 'Start Match' }));
    const [a, b] = within(court1).getAllByLabelText(/^Score for/);
    await user.type(a, '11');
    await user.type(b, '4');
    await user.click(within(court1).getByRole('button', { name: 'Record Result' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Confirm' }));

    // Court 1's next match is already under way, with a countdown so nobody misses it.
    const after = screen.getByRole('heading', { name: 'Court 1' }).closest('.court');
    expect(within(after).getByRole('status').textContent).toContain('Next match starting');
    expect(within(after).queryByRole('button', { name: 'Start Match' })).toBeNull();
    expect(within(after).getAllByLabelText(/^Score for/)).toHaveLength(2);
  });

  it('shows viewers whether auto-start is on, without the switch', () => {
    render(<LocalEvent canEdit={false} initial={{ ...initialState, autoStart: true }} />);
    expect(screen.getByText('⚡ Auto-start on')).toBeTruthy();
    expect(screen.queryByRole('switch')).toBeNull();
  });

  it('lets admins correct a result from Match History', async () => {
    const user = userEvent.setup();
    render(<LocalEvent />);
    for (const name of ['P1', 'P2', 'P3', 'P4']) await addPlayer(user, name);
    await user.click(screen.getByRole('button', { name: 'Start Match' }));
    await user.type(screen.getByLabelText('Score for P1 & P2'), '11');
    await user.type(screen.getByLabelText('Score for P3 & P4'), '7');
    await user.click(screen.getByRole('button', { name: 'Record Result' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Confirm' }));

    await user.click(screen.getByRole('button', { name: 'Edit the result of match 1' }));
    const dialog = screen.getByRole('dialog', { name: 'Edit match 1' });
    const save = within(dialog).getByRole('button', { name: 'Save result' });
    expect(save.disabled).toBe(true);
    await user.clear(within(dialog).getByLabelText('Score for P1 & P2'));
    await user.type(within(dialog).getByLabelText('Score for P1 & P2'), '7');
    expect(within(dialog).getByText('Scores can’t be tied.'.replace('’', "'"))).toBeTruthy();
    await user.clear(within(dialog).getByLabelText('Score for P3 & P4'));
    await user.type(within(dialog).getByLabelText('Score for P3 & P4'), '11');
    await user.click(save);

    expect(screen.getByText('7 – 11')).toBeTruthy();
    expect(screen.getByText('Edited')).toBeTruthy();
    // P3 now tops the leaderboard.
    const leaderboard = screen.getByRole('heading', { name: 'Leaderboard' }).closest('section');
    expect(within(leaderboard).getAllByRole('row')[1].textContent).toContain('P3');
  });

  it('shows viewers no edit buttons in Match History', () => {
    const state = {
      ...initialState,
      matchHistory: [{ id: 1, courtId: 1, teams: [['A', 'B'], ['C', 'D']], playerIds: ['a', 'b', 'c', 'd'], scores: [11, 3], finishedAt: '2026-10-30T10:00:00Z' }],
    };
    render(<LocalEvent canEdit={false} initial={state} />);
    expect(screen.queryByRole('button', { name: /Edit the result/ })).toBeNull();
  });

  it('lets admins stop a match in play after confirming', async () => {
    const user = userEvent.setup();
    render(<LocalEvent />);
    for (const name of ['P1', 'P2', 'P3', 'P4']) await addPlayer(user, name);
    await user.click(screen.getByRole('button', { name: 'Start Match' }));

    await user.click(screen.getByRole('button', { name: 'Stop match' }));
    const dialog = screen.getByRole('dialog', { name: 'Stop the match on Court 1?' });
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('button', { name: 'Record Result' })).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Stop match' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Stop match' }));
    expect(screen.queryByRole('button', { name: 'Record Result' })).toBeNull();
    const court = screen.getByRole('heading', { name: 'Court 1' }).closest('.court');
    expect(within(court).getByRole('button', { name: 'Start Match' })).toBeTruthy();
    expect(within(court).getByText('P1 & P2')).toBeTruthy();
  });

  it('grays out the courts of an ended event, whatever was left on them', () => {
    let state = initialState;
    for (const id of ['1', '2', '3', '4']) {
      state = tournamentReducer(state, { type: 'ADD_PLAYER', player: { id, name: `P${id}`, skill: 'Beginner' } });
    }
    render(<TournamentView state={state} dispatch={() => {}} canEdit={false} event={{ id: 'e', name: 'Done', status: 'ended', capacity: 8 }} />);
    const courts = screen.getByRole('heading', { name: 'Courts' }).closest('section');
    expect(courts.className).toContain('panel-closed');
    expect(courts.querySelector('.closed-chip').textContent).toBe('Closed');
    expect(within(courts).getAllByText('Event ended.')).toHaveLength(2);
    expect(within(courts).queryByText('P1 & P2')).toBeNull();
    expect(screen.queryByRole('region', { name: 'Coming up' })).toBeNull();
  });

  it('lets admins only correct results and levels on an ended event reopened for edits', () => {
    let state = initialState;
    for (const id of ['1', '2', '3', '4', '5']) {
      state = tournamentReducer(state, { type: 'ADD_PLAYER', player: { id, name: `P${id}`, skill: 'Beginner' } });
    }
    state = tournamentReducer(state, { type: 'START_MATCH', courtId: 1, startedAt: 'a' });
    state = tournamentReducer(state, { type: 'FINISH_MATCH', courtId: 1, scores: [11, 3], finishedAt: '2026-10-30T10:00:00Z' });
    const event = { id: 'e', name: 'Done', status: 'ended', editing: true, capacity: 8 };
    render(<TournamentView state={state} dispatch={() => {}} canEdit event={event} />);

    expect(screen.getByRole('button', { name: 'Edit the result of match 1' })).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /Change P\d's level/ }).length).toBeGreaterThan(0);
    expect(screen.queryByLabelText('Player name')).toBeNull();
    expect(screen.queryByRole('button', { name: /Hold|Remove/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Reset Event' })).toBeNull();
    expect(screen.queryByRole('button', { name: '+ Add Court' })).toBeNull();
  });

  it('shows tied medals and Team-up players greyed out on the live Leaderboard', async () => {
    const user = userEvent.setup();
    const record = (id, wins, losses, pointsFor, pointsAgainst) => ({
      id, name: `P${id}`, skill: 'Beginner', wins, losses, pointsFor, pointsAgainst, gamesOffset: 0,
    });
    const initial = {
      ...initialState,
      players: { 1: record('1', 3, 0, 33, 10), 2: record('2', 3, 0, 33, 10), 3: record('3', 1, 0, 11, 5), 4: record('4', 0, 3, 10, 33) },
      matchHistory: [{ id: 1, courtId: 1, teams: [['P3', 'P4'], ['P1', 'P2']], playerIds: ['3', '4', '1', '2'], teamUp: [true, false], scores: [11, 5] }],
    };
    render(<LocalEvent initial={initial} />);
    const board = screen.getByRole('heading', { name: 'Leaderboard' }).closest('section');
    expect(within(board).getAllByRole('img', { name: '1st place' })).toHaveLength(2);
    expect(within(board).getByText('<3 games')).toBeTruthy();

    await user.click(within(board).getByRole('switch', { name: 'Hide Team-up players from the rankings' }));
    expect(within(board).getByText('Not ranked: Team-up')).toBeTruthy();
    const rows = within(board).getAllByRole('row').filter((r) => r.className === 'row-unranked');
    expect(rows.map((r) => r.textContent.match(/P\d/)[0])).toEqual(['P3', 'P4']);
  });

  describe('an ended event', () => {
    const record = (id, wins, losses, pointsFor, pointsAgainst, extra = {}) => ({
      id, name: `P${id}`, skill: 'Beginner', wins, losses, pointsFor, pointsAgainst, gamesOffset: 0, ...extra,
    });
    const state = {
      ...initialState,
      players: {
        1: record('1', 2, 1, 30, 20),
        2: record('2', 3, 0, 33, 10),
        3: record('3', 1, 2, 20, 30, { memberType: 'guest' }),
        4: record('4', 2, 1, 31, 25),
        5: record('5', 0, 3, 12, 33, { removed: true }),
        6: record('6', 0, 0, 0, 0),
      },
      matchHistory: [{ id: 1, courtId: 1, teams: [['P1', 'P2'], ['P3', 'P4']], playerIds: ['1', '2', '3', '4'], scores: [11, 3], finishedAt: '2026-10-30T10:00:00Z' }],
    };
    const event = { id: 'e', name: 'Year End', startsAt: '2026-10-31T18:00', status: 'ended', capacity: 8 };

    it('puts the podium and rankings first, with the match details folded below', () => {
      render(<TournamentView state={state} dispatch={() => {}} canEdit={false} event={event} />);
      const results = screen.getByRole('region', { name: 'Final results' });
      expect(within(results).getByText('5 players · 1 match', { exact: false })).toBeTruthy();

      const podium = within(results).getByRole('list', { name: 'Top three' });
      // Shown 2nd, 1st, 3rd: P1 edges P4 on points.
      expect(within(podium).getAllByRole('listitem').map((li) => li.textContent.match(/(\d\w\w): (P\d)/).slice(1).join(' '))).toEqual([
        '2nd P1',
        '1st P2',
        '3rd P4',
      ]);
      expect(within(podium).getByText('Champion')).toBeTruthy();

      // Rank, initials, then the name and its tags.
      expect(results.textContent).toMatch(/4P\s*P3\s*Guest/);
      expect(results.textContent).toMatch(/5P\s*P5\s*Out/);
      expect(results.textContent).toContain("Didn't play: P6");

      expect(screen.queryByRole('heading', { name: 'Leaderboard' })).toBeNull();
      const details = document.querySelector('details.match-details');
      expect(details.open).toBe(false);
      expect(within(details).getByText('Match details')).toBeTruthy();
    });

    it('opens the match details while reopened for edits, with the result editor', () => {
      render(<TournamentView state={state} dispatch={() => {}} canEdit event={{ ...event, editing: true }} />);
      expect(document.querySelector('details.match-details').open).toBe(true);
      expect(screen.getByRole('button', { name: 'Edit the result of match 1' })).toBeTruthy();
    });

    it('lets anyone save the results as a picture', async () => {
      const user = userEvent.setup();
      const { toPng } = await import('html-to-image');
      const saved = [];
      const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function () {
        saved.push([this.download, this.href]);
      });
      render(<TournamentView state={state} dispatch={() => {}} canEdit={false} event={event} />);
      await user.click(screen.getByRole('button', { name: /Download/ }));
      await waitFor(() => expect(saved).toHaveLength(1));
      // The picture is a desktop-width copy of the title, podium and Top 10 only.
      const [picture, options] = toPng.mock.calls[0];
      expect(options).toMatchObject({ pixelRatio: 2 });
      expect(picture.className).toContain('results-desktop');
      expect(picture.style.width).toBe('1000px');
      expect(picture.textContent).toContain('Year End');
      expect(picture.textContent).toContain('SKIBIDINKS');
      expect(picture.querySelector('button')).toBeNull();
      expect(picture.textContent).not.toContain("Didn't play");
      // The copy is gone once saved.
      expect(document.querySelector('.results-picture')).toBeNull();
      expect(saved).toEqual([['year-end-results.png', 'data:image/png;base64,AAAA']]);
      click.mockRestore();
    });

    it('says when nobody played', () => {
      render(<TournamentView state={initialState} dispatch={() => {}} canEdit={false} event={event} />);
      expect(screen.getByText('No matches were played.')).toBeTruthy();
    });

    it('shares a podium place between players in a true tie', () => {
      const tied = {
        ...state,
        players: { ...state.players, 1: record('1', 3, 0, 33, 10) },
      };
      render(<TournamentView state={tied} dispatch={() => {}} canEdit={false} event={event} />);
      const podium = screen.getByRole('list', { name: 'Top three' });
      const spots = within(podium).getAllByRole('listitem').map((li) => li.querySelector('.results-name').textContent);
      expect(spots).toEqual(['2nd: P4', '1st: P1&P2', '3rd: P3Guest']);
      expect(within(podium).getByText('Champions')).toBeTruthy();
    });

    // P1 and P2 won the only match as a Team-up pair.
    const teamed = {
      ...state,
      matchHistory: [{ ...state.matchHistory[0], teamUp: [true, false] }],
    };

    function EndedEvent({ initial }) {
      const [current, dispatch] = useReducer(tournamentReducer, initial);
      return (
        <TournamentView state={current} dispatch={dispatch} canEdit={false} organizer={{ isOrganizer: true }} event={event} />
      );
    }

    it('lets organizers hide Team-up players from the rankings, and show them again', async () => {
      const user = userEvent.setup();
      render(<EndedEvent initial={teamed} />);
      const toggle = screen.getByRole('switch', { name: 'Hide Team-up players from the rankings' });
      expect(screen.queryByRole('list', { name: 'Not ranked: Team-up' })).toBeNull();

      await user.click(toggle);
      const unranked = screen.getByRole('list', { name: 'Not ranked: Team-up' });
      expect(within(unranked).getAllByRole('listitem').map((li) => li.textContent.match(/P\d/)[0])).toEqual(['P1', 'P2']);
      const podium = screen.getByRole('list', { name: 'Top three' });
      expect([...podium.textContent.matchAll(/: (P\d)/g)].map((m) => m[1]).sort()).toEqual(['P3', 'P4', 'P5']);
      expect(within(podium).getByText('Champion')).toBeTruthy();

      await user.click(toggle);
      expect(screen.queryByRole('list', { name: 'Not ranked: Team-up' })).toBeNull();
    });

    it('tells viewers Team-ups aren\'t ranked, without the switch', () => {
      render(<TournamentView state={{ ...teamed, hideTeamUps: true }} dispatch={() => {}} canEdit={false} event={event} />);
      expect(screen.getByText('Team-ups not ranked')).toBeTruthy();
      expect(screen.queryByRole('switch', { name: /Hide Team-up/ })).toBeNull();
    });

    it('highlights the top 10 and puts everyone below in a scrollable list', () => {
      const players = {};
      for (let i = 1; i <= 13; i++) {
        players[i] = record(String(i), 20 - i, i, 200 - i, 100 + i);
      }
      render(<TournamentView state={{ ...initialState, players }} dispatch={() => {}} canEdit={false} event={event} />);
      const top = screen.getByRole('list', { name: '4th to 10th' });
      expect(within(top).getAllByRole('listitem')).toHaveLength(7);
      const others = screen.getByRole('list', { name: '11th and below' });
      expect(others.className).toContain('ranking-scroll');
      expect(within(others).getAllByRole('listitem').map((li) => li.textContent.slice(0, 2))).toEqual(['11', '12', '13']);
    });
  });

  it('asks for a court’s number or name before adding it, and renames courts', async () => {
    const user = userEvent.setup();
    render(<LocalEvent />);
    for (const name of ['P1', 'P2', 'P3', 'P4']) await addPlayer(user, name);
    await user.click(screen.getByRole('button', { name: 'Start Match' }));

    await user.click(screen.getByRole('button', { name: '+ Add Court' }));
    const dialog = screen.getByRole('dialog', { name: 'Add a court' });
    const field = within(dialog).getByLabelText('Court number or name');
    expect(field.value).toBe('3');
    await user.clear(field);
    await user.type(field, 'Center Court');
    await user.click(within(dialog).getByRole('button', { name: 'Add court' }));
    expect(screen.getByRole('heading', { name: 'Center Court' })).toBeTruthy();

    // Renaming the court in play doesn't stop its match.
    await user.click(screen.getByRole('button', { name: 'Rename Court 1' }));
    const rename = screen.getByRole('dialog', { name: 'Rename Court 1' });
    await user.clear(within(rename).getByLabelText('Court number or name'));
    await user.type(within(rename).getByLabelText('Court number or name'), '7');
    await user.click(within(rename).getByRole('button', { name: 'Save' }));
    const court = screen.getByRole('heading', { name: 'Court 7' }).closest('.court');
    expect(within(court).getByRole('button', { name: 'Record Result' })).toBeTruthy();

    // Match History keeps the name the court had.
    await user.type(within(court).getByLabelText('Score for P1 & P2'), '11');
    await user.type(within(court).getByLabelText('Score for P3 & P4'), '5');
    await user.click(within(court).getByRole('button', { name: 'Record Result' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Confirm' }));
    expect(screen.getByText(/Match 1 · Court 7 ·/)).toBeTruthy();
  });

  it('turns away a court name that is already used', async () => {
    const user = userEvent.setup();
    render(<LocalEvent />);
    await user.click(screen.getByRole('button', { name: '+ Add Court' }));
    const field = screen.getByLabelText('Court number or name');
    await user.clear(field);
    await user.type(field, '2');
    await user.click(screen.getByRole('button', { name: 'Add court' }));
    expect(screen.getByText('There’s already a Court 2.'.replace('’', "'"))).toBeTruthy();
  });
});

describe('resultsFileName', () => {
  it('names the picture after the event', () => {
    expect(resultsFileName('Halloween Open Play!')).toBe('halloween-open-play-results.png');
    expect(resultsFileName('💥')).toBe('event-results.png');
  });
});
