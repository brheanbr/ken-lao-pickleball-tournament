// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import EventDetails from './EventDetails';

afterEach(cleanup);

const EVENT = {
  id: 'o',
  name: 'Saturday Rally',
  location: 'O2 Court 5',
  startsAt: '2026-10-31T08:00',
  capacity: 4,
  status: 'open',
  description: 'Bring water.\nParking at the back.',
  fee: 200,
  paymentInfo: 'GCash 0917 123 4567 (Brae)',
};
const PLAYERS = [
  { id: '1', name: 'Ana', memberType: 'member' },
  { id: '2', name: 'Bo', memberType: 'guest' },
];

describe('EventDetails', () => {
  it('shows the description, fee, how to pay and who is going', async () => {
    const user = userEvent.setup();
    const onRegister = vi.fn();
    render(<EventDetails event={EVENT} players={PLAYERS} myRegistration={null} onRegister={onRegister} />);

    expect(screen.getByRole('heading', { name: 'Saturday Rally' })).toBeTruthy();
    expect(screen.getByAltText('SKIBIDINKS Pickleball logo')).toBeTruthy();
    expect(screen.getByText(/Bring water\.\s+Parking at the back\./)).toBeTruthy();
    expect(screen.getAllByText(/₱200/).length).toBeGreaterThan(0);
    expect(screen.getByText('GCash 0917 123 4567 (Brae)')).toBeTruthy();
    expect(screen.getByText('2/4 signed up')).toBeTruthy();

    const going = screen.getByRole('region', { name: /Who’s going|Who's going/ });
    const rows = within(going).getAllByRole('listitem');
    expect(rows[0].textContent).toContain('AnaMember');
    expect(rows[1].textContent).toContain('BoGuest');

    await user.click(screen.getByRole('button', { name: 'Register' }));
    expect(onRegister).toHaveBeenCalled();
  });

  it('says Free, and shows when you are registered', () => {
    render(
      <EventDetails
        event={{ ...EVENT, fee: 0, paymentInfo: '', description: '' }}
        players={PLAYERS}
        myRegistration={{ playerId: '2', name: 'Bo' }}
        onRegister={() => {}}
      />
    );
    expect(screen.getAllByText('Free').length).toBeGreaterThan(0);
    expect(screen.queryByRole('region', { name: 'About this event' })).toBeNull();
    expect(screen.getByText(/You’re registered as|You're registered as/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Registrations' })).toBeTruthy();
  });

  it('shows the waitlist in order, and Join waitlist when full', () => {
    const full = { ...EVENT, capacity: 2 };
    const waitlist = [
      { id: 'w1', name: 'Wes', memberType: 'guest' },
      { id: 'w2', name: 'Vi', memberType: 'member' },
    ];
    render(<EventDetails event={full} players={PLAYERS} waitlist={waitlist} myRegistration={null} onRegister={() => {}} />);
    expect(screen.getByText('Full · 2 on the waitlist')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Join waitlist' })).toBeTruthy();
    const card = screen.getByRole('region', { name: /Waitlist/ });
    expect(within(card).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['#1WesGuest', '#2ViMember']);
  });
});
