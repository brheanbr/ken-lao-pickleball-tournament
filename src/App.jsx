import { useEffect, useState } from 'react';
import { useLiveTournament } from './state/useLiveTournament';
import { isPlaying } from './state/tournamentReducer';
import TournamentView from './components/TournamentView';
import Header from './components/Header';
import EventBar from './components/EventBar';
import Landing from './components/Landing';
import EventNav from './components/EventNav';
import AdminMenu from './components/AdminMenu';
import AdminPage from './components/AdminPage';
import MembersPage from './components/MembersPage';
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

// Pages live in the address so Back works and links can be shared:
// `#/` is the landing page, `#/event/<id>` an event's screen, and the
// organizer's pages are `#/dashboard`, `#/members`, `#/open-plays` and
// `#/settings`. Visitors can open Open Plays too (it's the landing page).
const EVENT_ROUTE = /^#\/event\/(.+)$/;
const ADMIN_ONLY_PAGES = ['dashboard', 'members', 'settings'];
const PAGES = [...ADMIN_ONLY_PAGES, 'open-plays'];

function readRoute() {
  const { hash } = window.location;
  const event = hash.match(EVENT_ROUTE);
  if (event) return { page: 'event', eventId: decodeURIComponent(event[1]) };
  const page = hash.replace(/^#\/?/, '');
  return { page: PAGES.includes(page) ? page : 'home', eventId: null };
}

const hashFor = (page, eventId) =>
  page === 'event' ? `#/event/${encodeURIComponent(eventId)}` : page === 'home' ? '#/' : `#/${page}`;

// Redirects replace the current entry, so Back doesn't bounce straight back.
const goTo = (page, eventId) => {
  window.location.hash = hashFor(page, eventId);
};
const redirect = (page) => window.location.replace(hashFor(page));

const ADMIN_PAGE_TEXT = {
  dashboard: { title: 'Dashboard', description: 'Your home as organizer.' },
  members: { title: 'Members', description: 'Members and guests, for overall rankings.' },
  settings: { title: 'Settings', description: 'How the app runs your events.' },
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
  const [route, setRoute] = useState(readRoute);
  const routeId = route.eventId;

  // Updates the screen straight away too, so what's done alongside (opening
  // registration) doesn't wait for the hashchange.
  const navigate = (page, eventId = null) => {
    goTo(page, eventId);
    setRoute({ page, eventId });
  };
  const open = (eventId) => navigate('event', eventId);
  // Admins' list of events is Open Plays; visitors' is the landing page.
  const eventsPage = isOrganizer ? 'open-plays' : 'home';

  useEffect(() => {
    const onHashChange = () => setRoute(readRoute());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const liveEvent = events?.find((e) => e.status === 'live');
  const routed = routeId && events?.find((e) => e.id === routeId);
  const adminOnly = ADMIN_ONLY_PAGES.includes(route.page);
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

  // Once a remembered admin sign-in has had its chance: an event that can't be
  // seen (or no longer exists) leads back to the list of events; organizer
  // pages are for organizers; and an organizer's home is their Dashboard.
  useEffect(() => {
    if (!events || authPending) return;
    if (routeId && !routed) redirect(eventsPage);
    else if (adminOnly && !isOrganizer) redirect('home');
    else if (route.page === 'home' && isOrganizer) redirect('dashboard');
  }, [route.page, routeId, events, Boolean(routed), authPending, isOrganizer]); // eslint-disable-line react-hooks/exhaustive-deps

  // A newly created event opens straight away.
  useEffect(() => {
    if (live.createdId) goTo('event', live.createdId);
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

  const menu = isOrganizer && (
    <AdminMenu
      current={route.page}
      onNavigate={(page) => navigate(page)}
      onLogout={() => {
        organizer.lock();
        navigate('home');
      }}
    />
  );

  const registration = registerOpen && state && (
    <RegistrationModal
      event={currentEvent}
      players={players}
      onCourtIds={new Set(state.courts.flatMap((c) => c.playerIds ?? []))}
      myRegistration={live.myRegistration}
      isOrganizer={isOrganizer}
      notice={notice}
      newcomerNickname={live.newcomerNickname}
      nicknameMatches={live.nicknameMatches}
      onLookup={live.lookupNickname}
      onRegister={live.register}
      onUnregister={live.unregister}
      onClose={() => setRegisterOpen(false)}
    />
  );

  if (adminOnly && isOrganizer) {
    return (
      <AdminPage {...ADMIN_PAGE_TEXT[route.page]} status={status} menu={menu} notice={noticeBar}>
        {/* The other pages show their "Nothing here yet" card for now. */}
        {route.page === 'members' ? (
          <MembersPage members={live.members} onAdd={live.addMember} onUpdate={live.updateMember} />
        ) : undefined}
      </AdminPage>
    );
  }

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
        menu={menu || null}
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

  const nav = <EventNav event={routed} onBack={() => navigate(eventsPage)} menu={menu || null} />;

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
        members={live.members}
        onAddPlayer={live.addPlayer}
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
