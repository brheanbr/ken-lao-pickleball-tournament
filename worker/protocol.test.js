import { describe, it, expect } from 'vitest';
import { initialState } from '../src/state/tournamentReducer.js';
import { handleMessage, LOCKOUT_MS, MAX_FAILURES, NO_FAILURES } from './protocol.js';

const PIN = 'secret-123';
const addPlayer = {
  type: 'ADD_PLAYER',
  player: { id: '1', name: 'Gwen', skill: 'Beginner' },
};

function send(message, overrides = {}) {
  return handleMessage({
    message: JSON.stringify(message),
    isOrganizer: false,
    state: initialState,
    pin: PIN,
    now: 1_000_000,
    failures: NO_FAILURES,
    ...overrides,
  });
}

describe('handleMessage', () => {
  it('rejects changes from viewers', () => {
    const result = send({ type: 'action', action: addPlayer });
    expect(result.state).toBe(initialState);
    expect(result.broadcast).toBe(false);
    expect(result.reply.type).toBe('error');
  });

  it('applies organizer changes and broadcasts them', () => {
    const result = send({ type: 'action', action: addPlayer }, { isOrganizer: true });
    expect(result.state.players['1'].name).toBe('Gwen');
    expect(result.broadcast).toBe(true);
    expect(result.reply).toBeNull();
  });

  it('sends back the current state when an action changes nothing', () => {
    const result = send(
      { type: 'action', action: { type: 'REMOVE_PLAYER', playerId: 'nobody' } },
      { isOrganizer: true }
    );
    expect(result.state).toBe(initialState);
    expect(result.broadcast).toBe(false);
    expect(result.reply).toEqual({ type: 'state', state: initialState });
  });

  it('unlocks the organizer with the right passcode', () => {
    const result = send({ type: 'auth', pin: PIN });
    expect(result.isOrganizer).toBe(true);
    expect(result.reply).toEqual({ type: 'auth', ok: true });
  });

  it('rejects a wrong passcode and counts the failure', () => {
    const result = send({ type: 'auth', pin: 'guess' });
    expect(result.isOrganizer).toBe(false);
    expect(result.reply).toMatchObject({ ok: false, reason: 'wrong-passcode' });
    expect(result.failures.count).toBe(1);
  });

  it('refuses everyone when no passcode is configured', () => {
    const result = send({ type: 'auth', pin: '' }, { pin: undefined });
    expect(result.isOrganizer).toBe(false);
    expect(result.reply).toMatchObject({ ok: false, reason: 'not-configured' });
  });

  it('locks out passcode attempts after too many failures, then recovers', () => {
    let failures = NO_FAILURES;
    for (let i = 0; i < MAX_FAILURES; i++) {
      failures = send({ type: 'auth', pin: 'guess' }, { failures }).failures;
    }

    // Even the right passcode is refused during the lockout.
    const locked = send({ type: 'auth', pin: PIN }, { failures, now: 1_000_000 + 1_000 });
    expect(locked.isOrganizer).toBe(false);
    expect(locked.reply.reason).toBe('too-many-attempts');

    const later = send({ type: 'auth', pin: PIN }, { failures, now: 1_000_000 + LOCKOUT_MS });
    expect(later.isOrganizer).toBe(true);
  });

  it('signs the organizer out on request', () => {
    const result = send({ type: 'lock' }, { isOrganizer: true });
    expect(result.isOrganizer).toBe(false);
  });

  it('ignores malformed messages', () => {
    const result = handleMessage({
      message: 'not json',
      isOrganizer: true,
      state: initialState,
      pin: PIN,
      now: 0,
      failures: NO_FAILURES,
    });
    expect(result.state).toBe(initialState);
    expect(result.reply.type).toBe('error');
  });
});
