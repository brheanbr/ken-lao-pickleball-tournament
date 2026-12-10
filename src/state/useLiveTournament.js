import { useCallback, useEffect, useRef, useState } from 'react';

const PIN_KEY = 'skibidinks-organizer-pin';
const REGISTRATIONS_KEY = 'skibidinks-registrations';
const MAX_RETRY_MS = 10_000;
const NOTICE_MS = 6000;

export const AUTH_ERRORS = {
  'wrong-passcode': "That passcode isn't right.",
  'too-many-attempts': 'Too many wrong tries. Wait a minute and try again.',
  'not-configured': 'No admin passcode has been set up on the server yet.',
};

// Why a sub-organizer was signed out without asking.
const SUB_SIGNED_OUT = {
  'event-ended': 'The event is over, so your sub-organizer passcode no longer works.',
  'passcode-changed': 'Your sub-organizer passcode was changed or removed by the organizer.',
};

// Remembered values are conveniences: if storage is blocked, the admin types
// the passcode again after a refresh and a visitor's own registration isn't
// highlighted.
function readStored(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}

function writeStored(key, value) {
  try {
    if (value == null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore: see readStored.
  }
}

// The passcode is stored as plain text, as it was before events existed.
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
    // Ignore: see readStored.
  }
}

function liveUrl() {
  const { protocol, host } = window.location;
  return `${protocol === 'https:' ? 'wss' : 'ws'}://${host}/api/live`;
}

/**
 * The event to show when nothing (or something no longer visible) is
 * selected: the live event; otherwise, for admins, the newest draft.
 * Viewers with nothing live get null and see the "no live event" screen.
 */
export function pickDefaultEvent(events, isOrganizer) {
  const live = events.find((e) => e.status === 'live');
  if (live) return live.id;
  if (!isOrganizer) return null;
  const drafts = events.filter((e) => e.status === 'draft');
  return drafts.length ? drafts.at(-1).id : null;
}

/**
 * Keeps the events in sync with the server over a WebSocket: the list of
 * events this visitor may see, and the game state of the one being watched.
 * Admins (signed in with the passcode) can create and run events; anyone can
 * register for a live one. Reconnects on its own if the connection drops.
 */
export function useLiveTournament() {
  const [events, setEvents] = useState(null);
  const [currentEventId, setCurrentEventId] = useState(null);
  const [eventState, setEventState] = useState(null);
  const [status, setStatus] = useState('connecting'); // connecting | live | offline
  const [isOrganizer, setIsOrganizer] = useState(false);
  // Signed in with the owner passcode: an admin who also has a private list.
  const [isOwner, setIsOwner] = useState(false);
  // The owner's private list of member ids, for registering several at once.
  const [ownerList, setOwnerList] = useState([]);
  // Signed in with an event's sub-organizer passcode: the one event they run.
  const [subEventId, setSubEventId] = useState(null);
  // Each event's sub-organizer passcode; only full admins receive them.
  const [subPasscodes, setSubPasscodes] = useState({});
  // The Dashboard's numbers for the range last asked for: { range, data }.
  const [dashboard, setDashboard] = useState(null);
  // The homepage's overall rankings, for the range last asked for: { range, data }.
  const [rankings, setRankings] = useState(null);
  // Members & Guests' totals by person id (games, events, …); admins only.
  const [memberStats, setMemberStats] = useState(null);
  const [authPending, setAuthPending] = useState(false);
  const [authError, setAuthError] = useState(null);
  const [notice, setNotice] = useState(null);
  // The roster of members and guests; only signed-in admins receive it.
  const [members, setMembers] = useState([]);
  // A nickname that isn't on the roster yet, waiting for gender and skill
  // level before it registers as a guest: { eventId, nickname }.
  const [newcomer, setNewcomer] = useState(null);
  // The server's "Are you …?" suggestions for what a visitor has typed.
  const [nicknameMatches, setNicknameMatches] = useState({ query: '', matches: [] });
  // The last event this admin created, so the screen can open it.
  const [createdId, setCreatedId] = useState(null);
  const [registrations, setRegistrations] = useState(() => readStored(REGISTRATIONS_KEY, {}));
  const socketRef = useRef(null);
  const pinRef = useRef(readPin());
  const currentRef = useRef(null);
  // Set when the visitor picks an event, so a newer default doesn't override it.
  const chosenRef = useRef(false);
  const isOrganizerRef = useRef(false);

  const send = useCallback((message) => {
    const socket = socketRef.current;
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
  }, []);

  const subscribeCurrent = useCallback(() => {
    if (currentRef.current) send({ type: 'subscribe', eventId: currentRef.current });
  }, [send]);

  const select = useCallback(
    (eventId) => {
      if (eventId === currentRef.current) return;
      currentRef.current = eventId;
      setCurrentEventId(eventId);
      setEventState(null);
      subscribeCurrent();
    },
    [subscribeCurrent]
  );

  useEffect(() => {
    if (!notice) return undefined;
    const timer = setTimeout(() => setNotice(null), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    let socket;
    let retryTimer;
    let retryMs = 1000;
    let stopped = false;

    const handlers = {
      events(msg) {
        setEvents(msg.events);
        const stillVisible = msg.events.some((e) => e.id === currentRef.current);
        if (!stillVisible) chosenRef.current = false;
        const keep = stillVisible && (chosenRef.current || currentRef.current);
        select(keep ? currentRef.current : pickDefaultEvent(msg.events, isOrganizerRef.current));
      },
      state(msg) {
        if (msg.eventId === currentRef.current) setEventState(msg.state);
      },
      auth(msg) {
        setAuthPending(false);
        isOrganizerRef.current = msg.ok;
        setIsOrganizer(msg.ok);
        setIsOwner(Boolean(msg.ok && msg.owner));
        setSubEventId(msg.ok ? (msg.eventId ?? null) : null);
        if (!msg.ok || !msg.owner) setOwnerList([]);
        if (!msg.ok || msg.eventId) setSubPasscodes({});
        if (msg.ok) {
          writePin(pinRef.current);
          setAuthError(null);
        } else {
          setMembers([]);
          pinRef.current = null;
          writePin(null);
          if (SUB_SIGNED_OUT[msg.reason]) setNotice(SUB_SIGNED_OUT[msg.reason]);
          else if (msg.reason !== 'signed-out') setAuthError(AUTH_ERRORS[msg.reason] ?? null);
        }
        // Signing in or out changes what can be watched; ask again.
        subscribeCurrent();
      },
      created(msg) {
        chosenRef.current = true;
        select(msg.eventId);
        setCreatedId(msg.eventId);
      },
      members(msg) {
        setMembers(msg.members);
      },
      ownerList(msg) {
        setOwnerList(msg.memberIds);
      },
      subPasscodes(msg) {
        setSubPasscodes(msg.passcodes);
      },
      dashboard(msg) {
        setDashboard({ range: msg.range, data: msg.data });
      },
      rankings(msg) {
        setRankings({ range: msg.range, data: msg.data });
      },
      memberStats(msg) {
        setMemberStats(msg.stats);
      },
      registeredMany(msg) {
        const parts = [];
        if (msg.added.length) parts.push(`Registered ${msg.added.length} (On Hold)`);
        if (msg.waitlisted.length) parts.push(`${msg.waitlisted.length} on the waitlist`);
        if (msg.skipped.length) parts.push(`${msg.skipped.length} already in`);
        setNotice(parts.join(' · ') || 'No one was registered.');
      },
      nicknameMatches(msg) {
        setNicknameMatches({ query: msg.query, matches: msg.matches });
      },
      registerDetails(msg) {
        setNewcomer({ eventId: msg.eventId, nickname: msg.nickname });
      },
      registered(msg) {
        setNewcomer(null);
        setRegistrations((prev) => {
          // `claim` is this device's private key for deleting its own registration.
          const next = {
            ...prev,
            [msg.eventId]: { playerId: msg.playerId, name: msg.name, claim: msg.claim },
          };
          writeStored(REGISTRATIONS_KEY, next);
          return next;
        });
      },
      error(msg) {
        setNotice(msg.message);
      },
    };

    function connect() {
      socket = new WebSocket(liveUrl());
      socketRef.current = socket;

      socket.onopen = () => {
        retryMs = 1000;
        setStatus('live');
        // Sign back in after a refresh or a dropped connection; watching
        // resumes once that's settled (drafts need the sign-in).
        if (pinRef.current) {
          setAuthPending(true);
          socket.send(JSON.stringify({ type: 'auth', pin: pinRef.current }));
        } else {
          subscribeCurrent();
        }
      };

      socket.onmessage = (event) => {
        let msg;
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }
        handlers[msg.type]?.(msg);
      };

      socket.onclose = () => {
        // Changes can't be sent while disconnected, so editing pauses until
        // the connection (and the admin sign-in) is back.
        isOrganizerRef.current = false;
        setIsOrganizer(false);
        setIsOwner(false);
        setSubEventId(null);
        setAuthPending(false);
        setMembers([]);
        setOwnerList([]);
        setSubPasscodes({});
        setDashboard(null);
        setMemberStats(null);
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
  }, [select, subscribeCurrent]);

  const forCurrent = (type, extra) => send({ type, eventId: currentRef.current, ...extra });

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
    // Leave admin mode straight away rather than waiting for the server, so
    // the screen doesn't briefly show admin pages after Log out.
    isOrganizerRef.current = false;
    setIsOrganizer(false);
    setIsOwner(false);
    setSubEventId(null);
    setMembers([]);
    setOwnerList([]);
    setSubPasscodes({});
    setDashboard(null);
    setMemberStats(null);
    send({ type: 'lock' });
  }, [send]);

  const requestDashboard = useCallback((range) => send({ type: 'dashboard', range }), [send]);
  const requestRankings = useCallback((range) => send({ type: 'rankings', range }), [send]);
  const requestMemberStats = useCallback(() => send({ type: 'memberStats' }), [send]);

  const currentEvent = events?.find((e) => e.id === currentEventId) ?? null;
  const state = currentEvent ? eventState : null;
  // Ended events are read-only unless reopened for edits (corrections only).
  const writable =
    ['draft', 'open', 'live'].includes(currentEvent?.status) ||
    (currentEvent?.status === 'ended' && Boolean(currentEvent.editing));
  const mine = currentEvent && registrations[currentEvent.id];

  return {
    events,
    currentEvent,
    state,
    status,
    notice,
    createdId,
    clearNotice: () => setNotice(null),
    canEdit: isOrganizer && status === 'live' && writable,
    selectEvent: (id) => {
      chosenRef.current = true;
      select(id);
    },
    dispatch: (action) => forCurrent('action', { action }),
    createEvent: (details) => send({ type: 'createEvent', details }),
    updateEvent: (eventId, details) => send({ type: 'updateEvent', eventId, details }),
    openRegistration: (eventId) => send({ type: 'openRegistration', eventId }),
    closeRegistration: (eventId) => send({ type: 'closeRegistration', eventId }),
    startEvent: (eventId) => send({ type: 'startEvent', eventId }),
    endEvent: (eventId) => send({ type: 'endEvent', eventId }),
    reopenEvent: (eventId) => send({ type: 'reopenEvent', eventId }),
    finishEditing: (eventId) => send({ type: 'finishEditing', eventId }),
    deleteEvent: (eventId) => send({ type: 'deleteEvent', eventId }),
    backToRegistration: (eventId) => send({ type: 'backToRegistration', eventId }),
    // `details` ({ gender, skill }) only for a nickname that isn't on the roster.
    register: (nickname, details) => forCurrent('register', { nickname, details }),
    newcomerNickname: newcomer && newcomer.eventId === currentEvent?.id ? newcomer.nickname : null,
    lookupNickname: (query) => send({ type: 'lookupNickname', query }),
    nicknameMatches,
    // Admins: add a player by nickname, with `details` for someone new.
    addPlayer: (nickname, details) => forCurrent('addPlayer', { nickname, details }),
    unregister: (playerId) =>
      forCurrent('unregister', { playerId, claim: registrations[currentEventId]?.claim }),
    members,
    addMember: (details, memberType) => send({ type: 'addMember', details, memberType }),
    updateMember: (memberId, changes) => send({ type: 'updateMember', memberId, changes }),
    deleteMember: (memberId) => send({ type: 'deleteMember', memberId }),
    // The owner's private list, and registering people from it.
    ownerList,
    setOwnerList: (memberIds) => send({ type: 'setOwnerList', memberIds }),
    registerMany: (memberIds) => forCurrent('registerMany', { memberIds }),
    // Full admins: each event's sub-organizer passcode, and setting one (an
    // empty passcode removes it).
    subPasscodes,
    setSubPasscode: (eventId, passcode) => send({ type: 'setSubPasscode', eventId, passcode }),
    // Full admins: the Dashboard's numbers for a range ('30d', '90d' or 'all').
    dashboard,
    requestDashboard,
    // Anyone: the overall rankings ('all', '30d' or '7d') for the homepage.
    rankings,
    requestRankings,
    // Full admins: games and events per person on Members & Guests.
    memberStats,
    requestMemberStats,
    // This device's registration for the current event, if it still exists.
    myRegistration: mine && state?.players[mine.playerId] ? mine : null,
    organizer: { isOrganizer, isOwner, subEventId, authPending, authError, unlock, lock },
  };
}
