import { useCallback, useEffect, useRef, useState } from 'react';

const PIN_KEY = 'skibidinks-organizer-pin';
const MAX_RETRY_MS = 10_000;

export const AUTH_ERRORS = {
  'wrong-passcode': "That passcode isn't right.",
  'too-many-attempts': 'Too many wrong tries. Wait a minute and try again.',
  'not-configured': 'No organizer passcode has been set up on the server yet.',
};

// The remembered passcode is a convenience: if storage is blocked, the
// organizer just types it again after a refresh.
function readPin() {
  try {
    return localStorage.getItem(PIN_KEY);
  } catch {
    return null;
  }
}

function writePin(pin) {
  try {
    if (pin) localStorage.setItem(PIN_KEY, pin);
    else localStorage.removeItem(PIN_KEY);
  } catch {
    // Ignore: see readPin.
  }
}

function liveUrl() {
  const { protocol, host } = window.location;
  return `${protocol === 'https:' ? 'wss' : 'ws'}://${host}/api/live`;
}

/**
 * Keeps the shared event in sync with the server over a WebSocket. Everyone
 * sees changes as they happen; only an organizer who has entered the passcode
 * can send them. Reconnects on its own if the connection drops.
 */
export function useLiveTournament() {
  const [state, setState] = useState(null);
  const [status, setStatus] = useState('connecting'); // connecting | live | offline
  const [isOrganizer, setIsOrganizer] = useState(false);
  const [authPending, setAuthPending] = useState(false);
  const [authError, setAuthError] = useState(null);
  const socketRef = useRef(null);
  const pinRef = useRef(readPin());

  const send = useCallback((message) => {
    const socket = socketRef.current;
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
  }, []);

  useEffect(() => {
    let socket;
    let retryTimer;
    let retryMs = 1000;
    let stopped = false;

    function connect() {
      socket = new WebSocket(liveUrl());
      socketRef.current = socket;

      socket.onopen = () => {
        retryMs = 1000;
        setStatus('live');
        // Sign back in after a refresh or a dropped connection.
        if (pinRef.current) {
          setAuthPending(true);
          socket.send(JSON.stringify({ type: 'auth', pin: pinRef.current }));
        }
      };

      socket.onmessage = (event) => {
        let msg;
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }
        if (msg.type === 'state') {
          setState(msg.state);
        } else if (msg.type === 'auth') {
          setAuthPending(false);
          setIsOrganizer(msg.ok);
          if (msg.ok) {
            writePin(pinRef.current);
            setAuthError(null);
          } else {
            pinRef.current = null;
            writePin(null);
            setAuthError(AUTH_ERRORS[msg.reason] ?? null);
          }
        } else if (msg.type === 'error') {
          console.warn('Live event:', msg.message);
        }
      };

      socket.onclose = () => {
        // Changes can't be sent while disconnected, so editing pauses until
        // the connection (and the organizer sign-in) is back.
        setIsOrganizer(false);
        setAuthPending(false);
        if (stopped) return;
        setStatus('offline');
        retryTimer = setTimeout(connect, retryMs);
        retryMs = Math.min(retryMs * 2, MAX_RETRY_MS);
      };
    }

    connect();
    return () => {
      stopped = true;
      clearTimeout(retryTimer);
      socket.close();
    };
  }, []);

  const dispatch = useCallback((action) => send({ type: 'action', action }), [send]);

  const unlock = useCallback(
    (pin) => {
      pinRef.current = pin;
      setAuthError(null);
      setAuthPending(true);
      send({ type: 'auth', pin });
    },
    [send]
  );

  const lock = useCallback(() => {
    pinRef.current = null;
    writePin(null);
    setIsOrganizer(false);
    send({ type: 'lock' });
  }, [send]);

  return {
    state,
    status,
    dispatch,
    canEdit: isOrganizer && status === 'live',
    organizer: { isOrganizer, authPending, authError, unlock, lock },
  };
}
