import { tournamentReducer } from '../src/state/tournamentReducer.js';
import { DEFAULT_WEIGHTS, MATCH_MODES } from '../src/utils/matchmaking.js';

// After this many wrong passcodes within the window, all passcode attempts
// are refused until the window ends.
export const MAX_FAILURES = 5;
export const LOCKOUT_MS = 60_000;

export const NO_FAILURES = { count: 0, since: 0 };

/**
 * Reads the MATCH_WEIGHTS setting: the chances of the games-played, win-record
 * and fresh-opponents rules, e.g. "80,10,10". Anything unusable falls back to
 * the default so a typo can't stop matchmaking.
 */
export function parseWeights(text) {
  if (typeof text !== 'string') return DEFAULT_WEIGHTS;
  const weights = text.split(/[\s,/]+/).filter(Boolean).map(Number);
  const valid =
    weights.length === MATCH_MODES.length &&
    weights.every((w) => Number.isFinite(w) && w >= 0) &&
    weights.some((w) => w > 0);
  return valid ? weights : DEFAULT_WEIGHTS;
}

/**
 * Handles one message from a connected browser. Pure, so the Durable Object is
 * a thin wrapper that stores the result and does the sending.
 *
 * Returns the next event state, the organizer flag for this connection, the
 * passcode failure count, an optional reply to the sender, and whether every
 * connection should get the new state.
 *
 * `seed` and `weights` decide the matchmaking rule for any new matchups.
 */
export function handleMessage({ message, isOrganizer, state, pin, now, failures, seed, weights }) {
  const result = { state, isOrganizer, failures, reply: null, broadcast: false };

  let msg;
  try {
    msg = JSON.parse(message);
  } catch {
    return { ...result, reply: error('Messages must be JSON.') };
  }

  switch (msg?.type) {
    case 'auth':
      return authenticate(result, msg.pin, pin, now);

    case 'lock':
      return { ...result, isOrganizer: false, reply: { type: 'auth', ok: false, reason: 'signed-out' } };

    case 'action': {
      if (!isOrganizer) return { ...result, reply: error('Only the organizer can make changes.') };
      if (typeof msg.action?.type !== 'string') return { ...result, reply: error('Missing action.') };

      let next;
      try {
        // The server always sets the matchmaking inputs; the browser can't.
        next = tournamentReducer(state, { ...msg.action, match: { seed, weights } });
      } catch {
        next = state;
      }
      // The reducer returns the same state for actions it rejects. Send the
      // sender the current state so its screen matches the server's.
      return next === state
        ? { ...result, reply: { type: 'state', state } }
        : { ...result, state: next, broadcast: true };
    }

    default:
      return { ...result, reply: error('Unknown message.') };
  }
}

function authenticate(result, given, pin, now) {
  if (!pin) return { ...result, reply: { type: 'auth', ok: false, reason: 'not-configured' } };

  // A window that has ended starts again from zero.
  let failures = now - result.failures.since >= LOCKOUT_MS ? NO_FAILURES : result.failures;
  if (failures.count >= MAX_FAILURES) {
    return { ...result, failures, reply: { type: 'auth', ok: false, reason: 'too-many-attempts' } };
  }

  if (typeof given === 'string' && safeEqual(given, pin)) {
    return { ...result, isOrganizer: true, failures, reply: { type: 'auth', ok: true } };
  }

  failures = { count: failures.count + 1, since: failures.count === 0 ? now : failures.since };
  return { ...result, isOrganizer: false, failures, reply: { type: 'auth', ok: false, reason: 'wrong-passcode' } };
}

// Compares every character so the time taken doesn't reveal how much matched.
function safeEqual(a, b) {
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return diff === 0;
}

const error = (message) => ({ type: 'error', message });
