import { describe, it, expect } from 'vitest';
import { initialState } from '../src/state/tournamentReducer.js';
import { handleMessage, LOCKOUT_MS, MAX_FAILURES, NO_FAILURES, parseWeights } from './protocol.js';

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

  it('makes matchups with the server seed and weights, ignoring any from the browser', () => {
    let state = initialState;
    for (const id of ['1', '2', '3']) {
      state = handleMessage({
        message: JSON.stringify({ type: 'action', action: { ...addPlayer, player: { ...addPlayer.player, id } } }),
        isOrganizer: true, state, pin: PIN, now: 0, failures: NO_FAILURES, seed: 1, weights: [0, 0, 1],
      }).state;
    }
    // The browser asks for the games rule; the server's weights say fresh.
    const result = handleMessage({
      message: JSON.stringify({
        type: 'action',
        action: { ...addPlayer, player: { ...addPlayer.player, id: '4' }, match: { seed: 7, weights: [1, 0, 0] } },
      }),
      isOrganizer: true, state, pin: PIN, now: 0, failures: NO_FAILURES, seed: 1, weights: [0, 0, 1],
    });
    expect(result.state.courts[0].matchedBy).toBe('fresh');
  });
});

describe('parseWeights', () => {
  it('reads three weights', () => {
    expect(parseWeights('80,10,10')).toEqual([80, 10, 10]);
    expect(parseWeights(' 70, 20 ,10 ')).toEqual([70, 20, 10]);
    expect(parseWeights('60/20/20')).toEqual([60, 20, 20]);
    expect(parseWeights('100,0,0')).toEqual([100, 0, 0]);
  });

  it('falls back to 80/10/10 when the setting is missing or unusable', () => {
    for (const bad of [undefined, '', '80,20', '80,10,10,5', 'a,b,c', '-5,50,55', '0,0,0']) {
      expect(parseWeights(bad)).toEqual([80, 10, 10]);
    }
  });
});
