import { useEffect, useState } from 'react';
import { useLiveTournament } from './state/useLiveTournament';
import { isPlaying } from './state/tournamentReducer';
import TournamentView from './components/TournamentView';
import Header from './components/Header';
import EventBar from './components/EventBar';
import Landing from './components/Landing';
import EventNav from './components/EventNav';
import RegistrationModal from './components/RegistrationModal';

const PROMPTED_KEY = 'skibidinks-register-prompted';

// The registration popup opens by itself once per event on each device;
// after that the Register button reopens it. Storage is a convenience only.
function wasPrompted(eventId) {
  try {
    return JSON.parse(localStorage.getItem(PROMPTED_KEY) ?? '[]').includes(eventId);
  } catch {
    return false;
  }
}

function markPrompted(eventId) {
  try {
    const seen = JSON.parse(localStorage.getItem(PROMPTED_KEY) ?? '[]');
    localStorage.setItem(PROMPTED_KEY, JSON.stringify([...seen, eventId].slice(-50)));
  } catch {
    // Ignore: see wasPrompted.
  }
}

// The landing page is `#/`; an event's screen is `#/event/<id>`, so Back
// returns to the landing and an event's link can be shared.
const EVENT_ROUTE = /^#\/event\/(.+)$/;
const routedEventId = () => decodeURIComponent(window.location.hash.match(EVENT_ROUTE)?.[1] ?? '') || null;
const goTo = (eventId) => {
  window.location.hash = eventId ? `#/event/${encodeURIComponent(eventId)}` : '#/';
};

const activePlayers = (state) => Object.values(state.players).filter((p) => !p.removed);

const BANNERS = {
  draft: 'Draft: only admins can see this event. Press Start event when you’re ready to go live.',
  ended: 'This event has ended. Results are final.',
};

export default function App() {
  const live = useLiveTournament();
  const { events, currentEvent, state, status, organizer, notice } = live;
  const { isOrganizer, authPending } = organizer;
  const [registerOpen, setRegisterOpen] = useState(false);
  const [routeId, setRouteId] = useState(routedEventId);

  // Updates the screen straight away too, so what's done alongside (opening
  // registration) doesn't wait for the hashchange.
  const open = (eventId) => {
    goTo(eventId);
    setRouteId(eventId);
  };

  useEffect(() => {
    const onHashChange = () => setRouteId(routedEventId());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const liveEvent = events?.find((e) => e.status === 'live');
  const routed = routeId && events?.find((e) => e.id === routeId);
  const isLive = currentEvent?.status === 'live';
  const players = state ? activePlayers(state) : [];
  const hasSlots = currentEvent && players.length < currentEvent.capacity;
  // An event's screen shows once it's the one being watched.
  const showEvent = Boolean(routed) && currentEvent?.id === routeId;

  // Watch the event in the address; on the landing, watch the live event so
  // its card can show who has signed up.
  useEffect(() => {
    if (routed) live.selectEvent(routed.id);
    else if (!routeId && liveEvent) live.selectEvent(liveEvent.id);
  }, [routed?.id, routeId, liveEvent?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // An event that can't be seen (or no longer exists) leads back to the landing,
  // once a remembered admin sign-in has had its chance to show drafts.
  useEffect(() => {
    if (routeId && events && !routed && !authPending) goTo(null);
  }, [routeId, events, Boolean(routed), authPending]); // eslint-disable-line react-hooks/exhaustive-deps

  // A newly created event opens straight away.
  useEffect(() => {
    if (live.createdId) goTo(live.createdId);
  }, [live.createdId]);

  // Visitors opening a live event with open slots get the registration popup
  // once; admins add players directly instead.
  useEffect(() => {
    if (!showEvent || !isLive || !state || isOrganizer || authPending) return;
    if (live.myRegistration || !hasSlots || wasPrompted(currentEvent.id)) return;
    markPrompted(currentEvent.id);
    setRegisterOpen(true);
  }, [showEvent, currentEvent?.id, isLive, Boolean(state), isOrganizer, authPending]); // eslint-disable-line react-hooks/exhaustive-deps

  // Registration closes with the event, or on leaving it.
  useEffect(() => {
    if (!isLive || !showEvent) setRegisterOpen(false);
  }, [isLive, showEvent, currentEvent?.id]);

  if (!events) {
    return (
      <main className="app">
        <p className="loading">
          {status === 'offline' ? 'Can’t reach the live event. Retrying…' : 'Connecting to the live event…'}
        </p>
      </main>
    );
  }

  const noticeBar = notice && !registerOpen && (
    <div className="notice" role="alert">
      <span>{notice}</span>
      <button className="text-button" onClick={live.clearNotice} aria-label="Dismiss">
        ✕
      </button>
    </div>
  );

  const registration = registerOpen && state && (
    <RegistrationModal
      event={currentEvent}
      players={players}
      onCourtIds={new Set(state.courts.flatMap((c) => c.playerIds ?? []))}
      myRegistration={live.myRegistration}
      isOrganizer={isOrganizer}
      notice={notice}
      onRegister={live.register}
      onUnregister={live.unregister}
      onClose={() => setRegisterOpen(false)}
    />
  );

  if (!routed) {
    return (
      <Landing
        events={events}
        liveState={isLive ? state : null}
        status={status}
        organizer={organizer}
        notice={noticeBar}
        onOpen={open}
        onRegister={
          !isOrganizer
            ? (id) => {
                open(id);
                setRegisterOpen(true);
              }
            : null
        }
        onCreate={live.createEvent}
      />
    );
  }

  const eventBar = (
    <EventBar
      events={events}
      currentEvent={routed}
      playerCount={players.length}
      inPlayCount={state ? state.courts.filter(isPlaying).length : 0}
      isOrganizer={isOrganizer}
      onUpdate={live.updateEvent}
      onStart={live.startEvent}
      onEnd={live.endEvent}
      onReopen={live.reopenEvent}
      onRegister={!isOrganizer ? () => setRegisterOpen(true) : null}
    />
  );

  const nav = <EventNav event={routed} onBack={() => open(null)} />;

  if (!showEvent || !state) {
    return (
      <main className="app view-enter">
        {nav}
        <Header status={status} eventStatus={routed.status} organizer={organizer} eventName={routed.name} />
        {eventBar}
        {noticeBar}
        <section className="panel empty-state">
          <p className="empty">Loading {routed.name}…</p>
        </section>
      </main>
    );
  }

  return (
    <>
      <TournamentView
        state={state}
        dispatch={live.dispatch}
        canEdit={live.canEdit}
        status={status}
        organizer={organizer}
        event={currentEvent}
        nav={nav}
        eventBar={eventBar}
        banner={
          <>
            {BANNERS[currentEvent.status] && (
              <p className={`event-banner event-banner-${currentEvent.status}`}>
                {BANNERS[currentEvent.status]}
              </p>
            )}
            {noticeBar}
          </>
        }
      />
      {registration}
    </>
  );
}
