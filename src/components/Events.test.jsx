// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { tournamentReducer, initialState } from '../state/tournamentReducer';
import EventBar from './EventBar';
import EventNav from './EventNav';
import EventForm from './EventForm';
import RegistrationModal from './RegistrationModal';
import AddPlayerForm from './AddPlayerForm';
import TournamentView from './TournamentView';

afterEach(cleanup);

const EVENT = {
  id: 'e',
  name: 'Friday Open Play',
  location: 'Court 5',
  startsAt: '2026-10-30T18:00',
  capacity: 4,
  status: 'live',
};

describe('EventForm', () => {
  it('asks for a name and a sensible capacity before saving', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    render(<EventForm onSave={onSave} onCancel={() => {}} />);

    await user.click(screen.getByRole('button', { name: 'Create event' }));
    expect(screen.getByText('Give the event a name.')).toBeTruthy();

    await user.type(screen.getByLabelText('Event name'), 'Friday Open Play');
    await user.clear(screen.getByLabelText('Capacity (players)'));
    await user.type(screen.getByLabelText('Capacity (players)'), '2');
    await user.click(screen.getByRole('button', { name: 'Create event' }));
    expect(screen.getByText(/Capacity must be a whole number from 4/)).toBeTruthy();
    expect(onSave).not.toHaveBeenCalled();

    await user.clear(screen.getByLabelText('Capacity (players)'));
    await user.type(screen.getByLabelText('Capacity (players)'), '16');
    await user.type(screen.getByLabelText('Location'), 'Court 5');
    await user.click(screen.getByRole('button', { name: 'Create event' }));
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Friday Open Play', location: 'Court 5', capacity: 16 })
    );
  });

  it('edits existing details', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    render(<EventForm event={EVENT} onSave={onSave} onCancel={() => {}} />);
    expect(screen.getByLabelText('Event name').value).toBe('Friday Open Play');
    await user.clear(screen.getByLabelText('Event name'));
    await user.type(screen.getByLabelText('Event name'), 'Saturday Open Play');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ name: 'Saturday Open Play' }));
  });
});

describe('AddPlayerForm', () => {
  it('is disabled when the event is full', () => {
    render(<AddPlayerForm onAdd={() => {}} full="Event is full (24/24)." />);
    expect(screen.getByText('Event is full (24/24).')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add to Queue' }).disabled).toBe(true);
  });
});

describe('RegistrationModal', () => {
  function stateWith(names, registered = true) {
    let state = initialState;
    names.forEach((name, i) => {
      state = tournamentReducer(state, {
        type: 'ADD_PLAYER',
        player: { id: String(i + 1), name, skill: 'Intermediate', registered },
      });
    });
    return state;
  }

  const renderModal = (state, props = {}) => {
    const handlers = { onRegister: vi.fn(), onUnregister: vi.fn(), onClose: vi.fn() };
    render(
      <RegistrationModal
        event={EVENT}
        players={Object.values(state.players)}
        onCourtIds={new Set(state.courts.flatMap((c) => c.playerIds ?? []))}
        myRegistration={null}
        isOrganizer={false}
        notice={null}
        {...handlers}
        {...props}
      />
    );
    return handlers;
  };

  it('registers a nickname and skill level, and shows the slots left', async () => {
    const user = userEvent.setup();
    const { onRegister } = renderModal(stateWith(['Gwen']));
    expect(screen.getByText(/slots left of/).textContent).toMatch(/3 slots left of 4/);

    expect(screen.getByLabelText('Skill level').value).toBe('Intermediate');
    await user.type(screen.getByLabelText('Nickname'), '  Frank ');
    await user.selectOptions(screen.getByLabelText('Skill level'), 'Advanced');
    await user.click(screen.getByRole('button', { name: 'Register' }));
    expect(onRegister).toHaveBeenCalledWith('Frank', 'Advanced');
  });

  it('rejects a nickname that is already registered', async () => {
    const user = userEvent.setup();
    renderModal(stateWith(['Gwen']));
    await user.type(screen.getByLabelText('Nickname'), 'gwen');
    expect(screen.getByText(/already registered/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Register' }).disabled).toBe(true);
  });

  it('closes registration when the event is full', () => {
    renderModal(stateWith(['A', 'B', 'C', 'D']));
    expect(screen.getByText('Event is full (4/4).')).toBeTruthy();
    expect(screen.getByLabelText('Nickname').disabled).toBe(true);
  });

  it('deletes a registration after confirming', async () => {
    const user = userEvent.setup();
    const { onUnregister } = renderModal(stateWith(['Gwen', 'Frank']));
    const list = screen.getByRole('heading', { name: /Registered/ }).parentElement;

    await user.click(within(list).getByRole('button', { name: "Delete Frank's registration" }));
    await user.click(within(list).getByRole('button', { name: 'Keep' }));
    expect(onUnregister).not.toHaveBeenCalled();

    await user.click(within(list).getByRole('button', { name: "Delete Frank's registration" }));
    await user.click(within(list).getByRole('button', { name: 'Delete' }));
    expect(onUnregister).toHaveBeenCalledWith('2');
  });

  it("only offers to delete visitors' own sign-ups that haven't played or aren't on court", () => {
    // Four registrations fill court 1; the fifth (added by an admin) waits.
    let state = stateWith(['A', 'B', 'C', 'D']);
    state = tournamentReducer(state, {
      type: 'ADD_PLAYER',
      player: { id: '5', name: 'Admin added', skill: 'Beginner' },
    });
    renderModal(state, { event: { ...EVENT, capacity: 10 } });
    expect(screen.queryAllByRole('button', { name: /Delete .*registration/ })).toHaveLength(0);
  });
});

describe('EventBar', () => {
  const events = [
    { ...EVENT, id: 'draft', name: 'Next week', status: 'draft' },
    { ...EVENT, id: 'live', name: 'Tonight', status: 'live' },
    { ...EVENT, id: 'past', name: 'Last week', status: 'ended' },
  ];

  it('offers the right admin actions for each status', () => {
    const props = { events, playerCount: 0, isOrganizer: true };
    const { rerender } = render(<EventBar {...props} currentEvent={events[0]} />);
    expect(screen.getByRole('button', { name: 'Start event' })).toBeTruthy();
    rerender(<EventBar {...props} currentEvent={events[1]} />);
    expect(screen.getByRole('button', { name: 'End event' })).toBeTruthy();
    rerender(<EventBar {...props} currentEvent={events[2]} />);
    expect(screen.getByRole('button', { name: 'Reopen' })).toBeTruthy();
  });

  it('offers to end the live event when starting another', async () => {
    const user = userEvent.setup();
    const onEnd = vi.fn();
    const onStart = vi.fn();
    render(
      <EventBar
        events={events}
        currentEvent={events[0]}
        playerCount={0}
        isOrganizer
        
        onStart={onStart}
        onEnd={onEnd}
      />
    );
    await user.click(screen.getByRole('button', { name: 'Start event' }));
    await user.click(screen.getByRole('button', { name: 'End “Tonight” and start' }));
    expect(onEnd).toHaveBeenCalledWith('live');
    expect(onStart).toHaveBeenCalledWith('draft');
  });

  it('keeps registrations open to view when the event is full', () => {
    render(
      <EventBar
        events={[events[1]]}
        currentEvent={events[1]}
        playerCount={4}
        isOrganizer={false}
        
        onRegister={() => {}}
      />
    );
    expect(screen.getByRole('button', { name: 'Registrations' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Register' })).toBeNull();
  });

  it('shows visitors no admin controls', () => {
    render(
      <EventBar
        events={events.filter((e) => e.status !== 'draft')}
        currentEvent={events[1]}
        playerCount={2}
        isOrganizer={false}
        
        onRegister={() => {}}
      />
    );
    expect(screen.getByRole('button', { name: 'Register' })).toBeTruthy();
    for (const name of [/New event/, /Edit details/, /End event/]) {
      expect(screen.queryByRole('button', { name })).toBeNull();
    }
  });
});

describe('EventNav', () => {
  it('goes back to all events', async () => {
    const user = userEvent.setup();
    const onBack = vi.fn();
    render(<EventNav event={EVENT} onBack={onBack} />);
    expect(screen.getByText('Friday Open Play')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'All events' }));
    expect(onBack).toHaveBeenCalled();
  });
});

describe('before matches start', () => {
  function waitingState() {
    let state = { ...initialState, playStarted: false };
    for (const id of ['1', '2', '3', '4', '5']) {
      state = tournamentReducer(state, {
        type: 'ADD_PLAYER',
        player: { id, name: `P${id}`, skill: 'Beginner' },
      });
    }
    return state;
  }

  it('lets the admin start matches, and courts wait until then', async () => {
    const user = userEvent.setup();
    const dispatch = vi.fn();
    render(<TournamentView state={waitingState()} dispatch={dispatch} canEdit />);
    expect(screen.getAllByText('Waiting for matches to start.')).toHaveLength(2);

    await user.click(screen.getByRole('button', { name: 'Start matches' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Start matches' }));
    expect(dispatch).toHaveBeenCalledWith({ type: 'START_PLAY' });
  });

  it('asks the admin to add a court before starting matches', () => {
    const state = { ...waitingState(), courts: [] };
    render(<TournamentView state={state} dispatch={() => {}} canEdit />);
    expect(screen.getByText('Add a court first.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Start matches' }).disabled).toBe(true);
    expect(screen.getByRole('button', { name: '+ Add Court' })).toBeTruthy();
  });

  it('tells viewers when no courts are set up yet', () => {
    render(<TournamentView state={{ ...waitingState(), courts: [] }} dispatch={() => {}} canEdit={false} />);
    expect(screen.getByText('No courts set up yet.')).toBeTruthy();
  });

  it('tells viewers play has not started, without the button', () => {
    render(<TournamentView state={waitingState()} dispatch={() => {}} canEdit={false} />);
    expect(screen.getByText("Matches haven't started yet.")).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Start matches' })).toBeNull();
  });
});

describe('Coming up', () => {
  function queueOf(count) {
    let state = { ...initialState, courts: [] };
    for (let i = 1; i <= count; i++) {
      state = tournamentReducer(state, {
        type: 'ADD_PLAYER',
        player: { id: String(i), name: `P${i}`, skill: 'Beginner' },
      });
    }
    return state;
  }

  it('shows everyone the one likely next match', () => {
    render(<TournamentView state={queueOf(8)} dispatch={() => {}} canEdit={false} />);
    const comingUp = screen.getByRole('region', { name: 'Coming up' });
    expect(within(comingUp).getAllByRole('listitem')).toHaveLength(1);
    expect(within(comingUp).getByText('Next')).toBeTruthy();
    expect(within(comingUp).getByText(/can change/)).toBeTruthy();
  });

  it('is hidden until four players are waiting', () => {
    render(<TournamentView state={queueOf(3)} dispatch={() => {}} canEdit={false} />);
    expect(screen.queryByRole('region', { name: 'Coming up' })).toBeNull();
  });
});

