import { useEffect, useState } from 'react';
import { useLiveTournament } from './state/useLiveTournament';
import { isPlaying } from './state/tournamentReducer';
import TournamentView from './components/TournamentView';
import Header from './components/Header';
import EventBar from './components/EventBar';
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

  const isLive = currentEvent?.status === 'live';
  const players = state ? activePlayers(state) : [];
  const hasSlots = currentEvent && players.length < currentEvent.capacity;

  // Visitors opening a live event with open slots get the registration popup
  // once; admins add players directly instead.
  useEffect(() => {
    if (!isLive || !state || isOrganizer || authPending || live.myRegistration || !hasSlots) return;
    if (wasPrompted(currentEvent.id)) return;
    markPrompted(currentEvent.id);
    setRegisterOpen(true);
  }, [currentEvent?.id, isLive, Boolean(state), isOrganizer, authPending]); // eslint-disable-line react-hooks/exhaustive-deps

  // Registration closes with the event.
  useEffect(() => {
    if (!isLive) setRegisterOpen(false);
  }, [isLive, currentEvent?.id]);

  if (!events) {
    return (
      <main className="app">
        <p className="loading">
          {status === 'offline' ? 'Can’t reach the live event. Retrying…' : 'Connecting to the live event…'}
        </p>
      </main>
    );
  }

  const eventBar = (
    <EventBar
      events={events}
      currentEvent={currentEvent}
      playerCount={players.length}
      inPlayCount={state ? state.courts.filter(isPlaying).length : 0}
      isOrganizer={isOrganizer}
      onSelect={live.selectEvent}
      onCreate={live.createEvent}
      onUpdate={live.updateEvent}
      onStart={live.startEvent}
      onEnd={live.endEvent}
      onReopen={live.reopenEvent}
      onRegister={!isOrganizer ? () => setRegisterOpen(true) : null}
    />
  );

  const noticeBar = notice && !registerOpen && (
    <div className="notice" role="alert">
      <span>{notice}</span>
      <button className="text-button" onClick={live.clearNotice} aria-label="Dismiss">
        ✕
      </button>
    </div>
  );

  // No event to show: nothing live for visitors, or nothing created yet.
  if (!currentEvent || !state) {
    const hasPast = events.some((e) => e.status === 'ended');
    return (
      <main className="app">
        <Header status={status} eventStatus={currentEvent?.status ?? 'none'} organizer={organizer} />
        {eventBar}
        {noticeBar}
        <section className="panel empty-state">
          {currentEvent ? (
            <p className="empty">Loading {currentEvent.name}…</p>
          ) : isOrganizer ? (
            <>
              <h2>No event open</h2>
              <p className="empty">
                Create a new event to get started, or pick one from the menu above.
              </p>
            </>
          ) : (
            <>
              <h2>No event is live right now</h2>
              <p className="empty">
                {hasPast
                  ? 'Check back soon. Results from past events are in the menu above.'
                  : 'Check back soon.'}
              </p>
            </>
          )}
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
      {registerOpen && (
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
      )}
    </>
  );
}
