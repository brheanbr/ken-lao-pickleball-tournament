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

// Opens Manage on the event bar and picks `item`.
async function manage(user, item) {
  await user.click(screen.getByRole('button', { name: /Manage/ }));
  await user.click(screen.getByRole('menuitem', { name: item }));
}
const menuItems = async (user) => {
  await user.click(screen.getByRole('button', { name: /Manage/ }));
  const names = screen.queryAllByRole('menuitem').map((item) => item.getAttribute('aria-label'));
  await user.keyboard('{Escape}');
  return names;
};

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

describe('EventForm ranking', () => {
  it('starts new events on Win % with Auto, and saves a typed minimum', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    render(<EventForm onSave={onSave} onCancel={() => {}} />);
    await user.type(screen.getByLabelText('Event name'), 'Rally');
    expect(screen.getByRole('button', { name: 'Win %' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'Auto' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText(/2 fewer than the most games/)).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Set number' }));
    await user.clear(screen.getByLabelText('Minimum games number'));
    await user.type(screen.getByLabelText('Minimum games number'), '7');
    await user.click(screen.getByRole('button', { name: 'Create event' }));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ ranking: 'percent', minGames: 7 }));
  });

  it('hides the minimum for Most wins, and prefills an event’s settings', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    render(<EventForm event={{ ...EVENT, ranking: 'percent', minGames: 5 }} onSave={onSave} onCancel={() => {}} />);
    expect(screen.getByLabelText('Minimum games number').value).toBe('5');
    await user.click(screen.getByRole('button', { name: 'Most wins' }));
    expect(screen.queryByLabelText('Minimum games number')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ ranking: 'wins' }));
  });

  it('reads an event saved before these settings as Win % with a minimum of 3', () => {
    render(<EventForm event={EVENT} onSave={() => {}} onCancel={() => {}} />);
    expect(screen.getByRole('button', { name: 'Set number' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByLabelText('Minimum games number').value).toBe('3');
  });
});

describe('EventForm extra details', () => {
  it('saves a description, a fee in pesos and how to pay', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    render(<EventForm onSave={onSave} onCancel={() => {}} />);
    await user.type(screen.getByLabelText('Event name'), 'Rally');
    await user.type(screen.getByLabelText(/Description/), 'Bring water');
    expect(screen.getByText('11/2000')).toBeTruthy();
    await user.type(screen.getByLabelText('Fee in pesos'), 'abc');
    await user.click(screen.getByRole('button', { name: 'Create event' }));
    expect(screen.getByText(/Enter the fee in pesos/)).toBeTruthy();

    await user.clear(screen.getByLabelText('Fee in pesos'));
    await user.type(screen.getByLabelText('Fee in pesos'), '1,500');
    await user.type(screen.getByLabelText('How to pay'), 'GCash 0917');
    await user.click(screen.getByRole('button', { name: 'Create event' }));
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ description: 'Bring water', fee: 1500, paymentInfo: 'GCash 0917', courts: 2 })
    );
  });

  it('asks for the number of courts only when creating', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    const { unmount } = render(<EventForm onSave={onSave} onCancel={() => {}} />);
    await user.type(screen.getByLabelText('Event name'), 'Rally');
    await user.clear(screen.getByLabelText('Number of courts'));
    await user.type(screen.getByLabelText('Number of courts'), '40');
    await user.click(screen.getByRole('button', { name: 'Create event' }));
    expect(screen.getByText(/Courts must be a whole number from 1 to 30/)).toBeTruthy();
    await user.clear(screen.getByLabelText('Number of courts'));
    await user.type(screen.getByLabelText('Number of courts'), '4');
    await user.click(screen.getByRole('button', { name: 'Create event' }));
    expect(onSave.mock.calls[0][0].courts).toBe(4);
    unmount();

    render(<EventForm event={{ ...EVENT, courts: 4 }} onSave={() => {}} onCancel={() => {}} />);
    expect(screen.queryByLabelText('Number of courts')).toBeNull();
  });
});

describe('AddPlayerForm', () => {
  it('is disabled when the event is full', () => {
    render(<AddPlayerForm onAdd={() => {}} full="Event is full (24/24)." />);
    expect(screen.getByText('Event is full (24/24).')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add Player' }).disabled).toBe(true);
  });
});

describe('AddPlayerForm with the members and guests list', () => {
  const MEMBERS = [
    { id: 'a', name: 'Ana Reyes', gender: 'Female', skill: 'Advanced', type: 'member', active: true },
    { id: 'b', name: 'Bo Cruz', gender: 'Male', skill: 'Beginner', type: 'guest', active: true },
  ];

  it('offers matching people and adds the one picked', async () => {
    const user = userEvent.setup();
    const onAdd = vi.fn();
    render(<AddPlayerForm onAdd={onAdd} members={MEMBERS} taken={['Bo Cruz']} />);
    await user.type(screen.getByLabelText('Player name'), 'r');
    const offers = screen.getByRole('list', { name: 'On the members and guests list' });
    expect(within(offers).getAllByRole('listitem')).toHaveLength(1);
    await user.click(within(offers).getByRole('button', { name: 'Add' }));
    expect(onAdd).toHaveBeenCalledWith('Ana Reyes', null);
    expect(screen.getByLabelText('Player name').value).toBe('');
  });

  it('asks a new nickname for gender and skill level', async () => {
    const user = userEvent.setup();
    const onAdd = vi.fn();
    render(<AddPlayerForm onAdd={onAdd} members={MEMBERS} />);
    await user.type(screen.getByLabelText('Player name'), 'Zed');
    const button = screen.getByRole('button', { name: 'Add Player' });
    expect(button.disabled).toBe(true);
    await user.click(screen.getByLabelText('Other'));
    await user.click(button);
    expect(onAdd).toHaveBeenCalledWith('Zed', { gender: 'Other', skill: 'Intermediate' });
  });

  it("won't add someone already in the event", async () => {
    const user = userEvent.setup();
    render(<AddPlayerForm onAdd={() => {}} members={MEMBERS} taken={['Bo Cruz']} />);
    await user.type(screen.getByLabelText('Player name'), 'bo cruz');
    expect(screen.getByText('“bo cruz” is already in this event.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add Player' }).disabled).toBe(true);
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

  it('registers a nickname on the list straight away, and shows the slots left', async () => {
    const user = userEvent.setup();
    const { onRegister } = renderModal(stateWith(['Gwen']));
    expect(screen.getByText(/slots left of/).textContent).toMatch(/3 slots left of 4/);
    expect(screen.queryByText('Gender')).toBeNull();

    await user.type(screen.getByLabelText('Nickname'), '  Frank ');
    await user.click(screen.getByRole('button', { name: 'Register' }));
    expect(onRegister).toHaveBeenCalledWith('Frank');
  });

  it('asks a new nickname for gender and skill level, then registers them as a guest', async () => {
    const user = userEvent.setup();
    const { onRegister } = renderModal(stateWith(['Gwen']), { newcomerNickname: 'Frank' });
    await user.type(screen.getByLabelText('Nickname'), 'frank');
    expect(screen.getByText('Welcome, frank!')).toBeTruthy();
    const button = screen.getByRole('button', { name: 'Register as guest' });
    expect(button.disabled).toBe(true);

    await user.click(screen.getByLabelText('Male'));
    await user.click(screen.getByLabelText('Advanced'));
    await user.click(button);
    expect(onRegister).toHaveBeenCalledWith('frank', { gender: 'Male', skill: 'Advanced' });

    // Changing the nickname goes back to looking it up.
    await user.type(screen.getByLabelText('Nickname'), 'y');
    expect(screen.queryByText(/Welcome/)).toBeNull();
  });

  it('offers listed people as you type, and registers the one you confirm', async () => {
    const user = userEvent.setup();
    const onLookup = vi.fn();
    const props = { onLookup, nicknameMatches: { query: 'an', matches: [{ name: 'Ana Reyes', type: 'member' }, { name: 'Gwen Anders', type: 'guest' }] } };
    const { onRegister } = renderModal(stateWith(['Gwen Anders']), props);
    await user.type(screen.getByLabelText('Nickname'), 'an');
    await vi.waitFor(() => expect(onLookup).toHaveBeenCalledWith('an'));

    // Gwen is already registered, so only Ana is offered.
    const offers = screen.getByRole('list', { name: 'Are you one of these?' });
    expect(within(offers).getAllByRole('listitem')).toHaveLength(1);
    expect(offers.textContent).toContain('Are you Ana Reyes?Member');
    await user.click(within(offers).getByRole('button', { name: "Yes, that's me" }));
    expect(onRegister).toHaveBeenCalledWith('Ana Reyes');
  });

  it('tags registrations as Member or Guest', () => {
    let state = initialState;
    for (const [id, name, memberType] of [['1', 'Ana', 'member'], ['2', 'Bo', 'guest']]) {
      state = tournamentReducer(state, { type: 'ADD_PLAYER', player: { id, name, skill: 'Beginner', registered: true, memberType } });
    }
    renderModal(state);
    const list = screen.getByRole('heading', { name: /Registered/ }).parentElement;
    expect(within(list).getByText('Ana').parentElement.textContent).toContain('Member');
    expect(within(list).getByText('Bo').parentElement.textContent).toContain('Guest');
  });

  it('rejects a nickname that is already registered', async () => {
    const user = userEvent.setup();
    renderModal(stateWith(['Gwen']));
    await user.type(screen.getByLabelText('Nickname'), 'gwen');
    expect(screen.getByText(/already registered/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Register' }).disabled).toBe(true);
  });

  it('tells visitors a full event puts them on the waitlist, and lets them join it', async () => {
    const user = userEvent.setup();
    const waitlist = [{ id: 'w1', name: 'Wes', memberType: 'guest', registered: true, waitlisted: true, registeredAt: '2026-10-31T11:02:00Z', wins: 0, losses: 0 }];
    const { onRegister } = renderModal(stateWith(['A', 'B', 'C', 'D']), { waitlist });
    expect(screen.getByText('Event is full (4/4).')).toBeTruthy();
    expect(screen.getByText(/This event is full\./).parentElement.textContent).toContain('waitlist (#2)');
    expect(screen.getByLabelText('Nickname').disabled).toBe(false);

    await user.type(screen.getByLabelText('Nickname'), 'Frank');
    await user.click(screen.getByRole('button', { name: 'Join waitlist' }));
    expect(onRegister).toHaveBeenCalledWith('Frank');

    const list = screen.getByRole('heading', { name: 'Waitlist (1)' }).parentElement;
    expect(list.textContent).toMatch(/#1\s*Wes\s*Guest/);
  });

  it('shows a visitor their place on the waitlist', () => {
    const waitlist = [
      { id: 'w1', name: 'Wes', registered: true, waitlisted: true, wins: 0, losses: 0 },
      { id: 'w2', name: 'Vi', registered: true, waitlisted: true, wins: 0, losses: 0 },
    ];
    renderModal(stateWith(['A', 'B', 'C', 'D']), { waitlist, myRegistration: { playerId: 'w2', name: 'Vi' } });
    expect(screen.getByText(/You.re on the waitlist \(#2\)/)).toBeTruthy();
  });

  it('lets admins move people between the event and the waitlist, needing a free spot', async () => {
    const user = userEvent.setup();
    const onMoveToWaitlist = vi.fn();
    const onPromote = vi.fn();
    const waitlist = [{ id: 'w1', name: 'Wes', registered: true, waitlisted: true, wins: 0, losses: 0 }];
    const props = { isOrganizer: true, onCourtIds: new Map([['1', 'Court 1']]), waitlist, onMoveToWaitlist, onPromote };

    // Full: moving in is disabled; A is on a court, so can't be moved out.
    renderModal(stateWith(['A', 'B', 'C', 'D']), props);
    expect(screen.getByRole('button', { name: 'Register Wes' }).disabled).toBe(true);
    expect(screen.queryByRole('button', { name: 'Move A to the waitlist' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Move B to the waitlist' }));
    expect(onMoveToWaitlist).toHaveBeenCalledWith('2');
    cleanup();

    // With a free spot, moving in works.
    renderModal(stateWith(['A', 'B', 'C']), props);
    await user.click(screen.getByRole('button', { name: 'Register Wes' }));
    expect(onPromote).toHaveBeenCalledWith('w1');
  });

  it('deletes your own registration after confirming, and only yours', async () => {
    const user = userEvent.setup();
    const { onUnregister } = renderModal(stateWith(['Gwen', 'Frank']), {
      myRegistration: { playerId: '2', name: 'Frank' },
    });
    const list = screen.getByRole('heading', { name: /Registered/ }).parentElement;
    // Gwen's sign-up isn't this visitor's to delete.
    expect(within(list).queryByRole('button', { name: "Delete Gwen's registration" })).toBeNull();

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
    renderModal(state, { event: { ...EVENT, capacity: 10 }, myRegistration: { playerId: '1', name: 'A' } });
    expect(screen.queryAllByRole('button', { name: /Delete .*registration/ })).toHaveLength(0);
  });

  it('shows admins the list to delete anyone not on court, without the sign-up form', async () => {
    const user = userEvent.setup();
    const { onUnregister, onClose } = renderModal(stateWith(['Gwen', 'Frank'], false), {
      isOrganizer: true,
      onCourtIds: new Set(),
    });
    expect(screen.getByRole('dialog', { name: 'Registrations for Friday Open Play' })).toBeTruthy();
    expect(screen.queryByLabelText('Nickname')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();

    const list = screen.getByRole('heading', { name: /Registered/ }).parentElement;
    await user.click(within(list).getByRole('button', { name: "Delete Gwen's registration" }));
    await user.click(within(list).getByRole('button', { name: 'Delete' }));
    expect(onUnregister).toHaveBeenCalledWith('1');

    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('warns admins that deleting someone on court calls off that match', async () => {
    const user = userEvent.setup();
    const { onUnregister } = renderModal(stateWith(['Gwen', 'Frank']), {
      isOrganizer: true,
      onCourtIds: new Map([['1', 'Court 2']]),
    });
    const list = screen.getByRole('heading', { name: /Registered/ }).parentElement;
    await user.click(within(list).getByRole('button', { name: "Delete Gwen's registration" }));
    expect(list.textContent).toContain('They’re on Court 2'.replace('’', "'"));
    await user.click(within(list).getByRole('button', { name: 'Delete' }));
    expect(onUnregister).toHaveBeenCalledWith('1');
  });
});

describe('EventBar', () => {
  const events = [
    { ...EVENT, id: 'draft', name: 'Next week', status: 'draft' },
    { ...EVENT, id: 'live', name: 'Tonight', status: 'live' },
    { ...EVENT, id: 'past', name: 'Last week', status: 'ended' },
  ];

  it('opens Registrations from the player count, except on ended events', async () => {
    const user = userEvent.setup();
    const onManageRegistrations = vi.fn();
    const props = { events, playerCount: 2, isOrganizer: true, onManageRegistrations };
    const { rerender } = render(<EventBar {...props} currentEvent={events[1]} />);
    await user.click(screen.getByRole('button', { name: /^Registrations: 2 of/ }));
    expect(onManageRegistrations).toHaveBeenCalled();
    rerender(<EventBar {...props} currentEvent={events[2]} />);
    expect(screen.queryByRole('button', { name: /Registrations/ })).toBeNull();
  });

  it('keeps the next step in view and the rest under Manage', async () => {
    const user = userEvent.setup();
    const props = { events, playerCount: 0, isOrganizer: true, onSetSubPasscode: () => {} };
    const { rerender } = render(<EventBar {...props} currentEvent={events[0]} />);
    expect(screen.getByRole('button', { name: 'Start event' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Open registration' })).toBeTruthy();
    expect(await menuItems(user)).toEqual(['Edit details', 'Sub-organizer']);
    rerender(<EventBar {...props} currentEvent={events[1]} />);
    expect(screen.getByRole('button', { name: 'End event' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Back to registration' })).toBeNull();
    expect(await menuItems(user)).toEqual(['Edit details', 'Sub-organizer', 'Back to registration']);
    rerender(<EventBar {...props} currentEvent={events[2]} />);
    expect(await menuItems(user)).toEqual(['Edit details']);
    expect(screen.getByRole('button', { name: 'Reopen for edits' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Start event' })).toBeNull();
    rerender(<EventBar {...props} currentEvent={{ ...events[2], editing: true }} />);
    expect(screen.getByText('Editing')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Done editing' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Reopen for edits' })).toBeNull();
  });

  it('takes a live event back to registration, and reopens an ended one for edits', async () => {
    const user = userEvent.setup();
    const onBackToRegistration = vi.fn();
    const onReopen = vi.fn();
    const onFinishEditing = vi.fn();
    const props = { events, playerCount: 4, inPlayCount: 1, isOrganizer: true, onBackToRegistration, onReopen, onFinishEditing };
    const { rerender } = render(<EventBar {...props} currentEvent={events[1]} />);
    await manage(user, 'Back to registration');
    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toContain('1 match is in play');
    await user.click(within(dialog).getByRole('button', { name: 'Back to registration' }));
    expect(onBackToRegistration).toHaveBeenCalledWith('live');

    rerender(<EventBar {...props} currentEvent={events[2]} />);
    await user.click(screen.getByRole('button', { name: 'Reopen for edits' }));
    expect(screen.getByRole('dialog').textContent).toMatch(/won.t go live/);
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Reopen for edits' }));
    expect(onReopen).toHaveBeenCalledWith('past');

    rerender(<EventBar {...props} currentEvent={{ ...events[2], editing: true }} />);
    await user.click(screen.getByRole('button', { name: 'Done editing' }));
    expect(onFinishEditing).toHaveBeenCalledWith('past');
  });

  it('opens a draft for registration, and closes it again', async () => {
    const user = userEvent.setup();
    const onOpenRegistration = vi.fn();
    const onCloseRegistration = vi.fn();
    const props = { events, playerCount: 0, isOrganizer: true, onOpenRegistration, onCloseRegistration };
    const { rerender } = render(<EventBar {...props} currentEvent={events[0]} />);
    await user.click(screen.getByRole('button', { name: 'Open registration' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Open registration' }));
    expect(onOpenRegistration).toHaveBeenCalledWith('draft');

    const open = { ...events[0], status: 'open' };
    rerender(<EventBar {...props} currentEvent={open} />);
    expect(screen.getByText('Open for registration')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Start event' })).toBeTruthy();
    await manage(user, 'Close registration');
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close registration' }));
    expect(onCloseRegistration).toHaveBeenCalledWith('draft');
  });

  it('lets visitors register for an event open for registration', () => {
    const open = { ...events[0], status: 'open' };
    render(<EventBar events={[open]} currentEvent={open} playerCount={1} isOrganizer={false} onRegister={() => {}} />);
    expect(screen.getByRole('button', { name: 'Register' })).toBeTruthy();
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

describe('sub-organizers', () => {
  const live = { ...EVENT, id: 'live', name: 'Tonight' };

  it('lets a full admin set, change and remove the event’s sub-organizer passcode', async () => {
    const user = userEvent.setup();
    const onSetSubPasscode = vi.fn();
    const props = { events: [live], currentEvent: live, playerCount: 2, isOrganizer: true, onSetSubPasscode };
    const { rerender } = render(<EventBar {...props} takenPasscodes={['other-1']} />);

    await manage(user, 'Sub-organizer');
    const dialog = screen.getByRole('dialog', { name: 'Sub-organizer' });
    const save = within(dialog).getByRole('button', { name: 'Save passcode' });
    await user.type(within(dialog).getByLabelText('Sub-organizer passcode'), 'abc');
    expect(within(dialog).getByText(/at least 4/)).toBeTruthy();
    expect(save.disabled).toBe(true);
    await user.type(within(dialog).getByLabelText('Sub-organizer passcode'), 'd');
    expect(save.disabled).toBe(false);
    await user.clear(within(dialog).getByLabelText('Sub-organizer passcode'));
    await user.type(within(dialog).getByLabelText('Sub-organizer passcode'), 'other-1');
    expect(within(dialog).getByText(/Another event/)).toBeTruthy();
    await user.clear(within(dialog).getByLabelText('Sub-organizer passcode'));
    await user.type(within(dialog).getByLabelText('Sub-organizer passcode'), ' court-boss ');
    await user.click(save);
    expect(onSetSubPasscode).toHaveBeenLastCalledWith('live', 'court-boss');

    rerender(<EventBar {...props} subPasscode="court-boss" />);
    expect(screen.getByText(/Sub-organizer on/)).toBeTruthy();
    await manage(user, 'Sub-organizer');
    expect(screen.getByText('court-boss')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Remove' }));
    expect(onSetSubPasscode).toHaveBeenLastCalledWith('live', '');
  });

  it('is not offered on ended events, or to sub-organizers', async () => {
    const user = userEvent.setup();
    const { rerender } = render(
      <EventBar events={[live]} currentEvent={{ ...live, status: 'ended' }} playerCount={2} isOrganizer onSetSubPasscode={() => {}} />
    );
    expect(await menuItems(user)).toEqual(['Edit details']);
    rerender(<EventBar events={[live]} currentEvent={live} playerCount={2} isOrganizer isSubOrganizer />);
    expect(screen.queryByRole('button', { name: 'End event' })).toBeNull();
    // They still run the event, without Edit details or Sub-organizer.
    expect(await menuItems(user)).toEqual(['Back to registration']);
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

  it('has no way back for a sub-organizer', () => {
    render(<EventNav event={EVENT} onBack={null} />);
    expect(screen.queryByRole('button', { name: 'All events' })).toBeNull();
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

