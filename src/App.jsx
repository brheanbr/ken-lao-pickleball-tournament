import { useEffect, useState } from 'react';
import { useLiveTournament } from './state/useLiveTournament';
import { courtLabel, isPlaying, isTakingPart, waitlistOf } from './state/tournamentReducer';
import TournamentView from './components/TournamentView';
import Header from './components/Header';
import EventBar from './components/EventBar';
import Landing from './components/Landing';
import EventNav from './components/EventNav';
import AdminMenu from './components/AdminMenu';
import AdminPage from './components/AdminPage';
import MembersPage from './components/MembersPage';
import SuperSettings from './components/SuperSettings';
import DashboardPage, { readRange, writeRange } from './components/DashboardPage';
import EventDetails, { EventInfo } from './components/EventDetails';
import RegistrationModal from './components/RegistrationModal';
import OwnerQuickAdd from './components/OwnerQuickAdd';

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
const ADMIN_ONLY_PAGES = ['dashboard', 'members', 'settings', 'super-settings'];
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
  dashboard: { title: 'Dashboard', description: 'How your open plays are going: attendance, players, rankings and fees.' },
  members: { title: 'Members', description: 'Members and guests, for overall rankings.' },
  settings: { title: 'Settings', description: 'How the app runs your events.' },
  'super-settings': {
    title: 'Super Settings',
    description: 'Every event in one place: correct match results, or delete an event.',
  },
};

const activePlayers = (state) => Object.values(state.players).filter(isTakingPart);

// Visitors can sign up while an event is open for registration or live.
const takesRegistrations = (event) => event?.status === 'open' || event?.status === 'live';

const BANNERS = {
  draft: 'Draft: only admins can see this event. Open registration to let people sign up, or press Start event to go live.',
  open: 'Open for registration: everyone can see this event and sign up. Press Start event when it’s time to play.',
  ended: 'This event has ended. Results are final.',
  editing:
    'Reopened for edits: correct results and levels. It stays under Past events and won’t go live. Press Done editing when finished.',
};

export default function App() {
  const live = useLiveTournament();
  const { events, currentEvent, state, status, organizer, notice } = live;
  const { isOrganizer, authPending, subEventId } = organizer;
  const [registerOpen, setRegisterOpen] = useState(false);
  // An event a visitor is signing up for from the landing page, without leaving it.
  const [registerFor, setRegisterFor] = useState(null);
  // The event opened in Super Settings.
  const [inspectId, setInspectId] = useState(null);
  // The Dashboard's time range, remembered on this device.
  const [dashboardRange, setDashboardRange] = useState(readRange);
  // The homepage rankings' period; All time each visit.
  const [rankingsRange, setRankingsRange] = useState('all');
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
  const canSignUp = takesRegistrations(currentEvent);
  const players = state ? activePlayers(state) : [];
  const hasSlots = currentEvent && players.length < currentEvent.capacity;
  // An event's screen shows once it's the one being watched.
  const showEvent = Boolean(routed) && currentEvent?.id === routeId;

  // Watch the event in the address. Elsewhere, watch the event opened in
  // Super Settings, or being signed up for, or else the live event so its
  // card can show who's in.
  useEffect(() => {
    const target = inspectId ?? registerFor ?? liveEvent?.id;
    if (routed) live.selectEvent(routed.id);
    else if (!routeId && target) live.selectEvent(target);
  }, [routed?.id, routeId, liveEvent?.id, registerFor, inspectId]); // eslint-disable-line react-hooks/exhaustive-deps

  // The event opened in Super Settings closes on leaving the page, or if it's deleted.
  useEffect(() => {
    if (!inspectId) return;
    if (route.page !== 'super-settings' || (events && !events.some((e) => e.id === inspectId))) {
      setInspectId(null);
    }
  }, [route.page, events, inspectId]);

  // Once a remembered admin sign-in has had its chance: a sub-organizer only
  // ever sees the event they run; an event that can't be seen (or no longer
  // exists) leads back to the list of events; organizer pages are for
  // organizers; and an organizer's home is their Dashboard.
  useEffect(() => {
    if (!events || authPending) return;
    if (subEventId) {
      if (routeId !== subEventId) window.location.replace(hashFor('event', subEventId));
    } else if (routeId && !routed) redirect(eventsPage);
    else if (adminOnly && !isOrganizer) redirect('home');
    else if (route.page === 'home' && isOrganizer) redirect('dashboard');
  }, [route.page, routeId, events, Boolean(routed), authPending, isOrganizer, subEventId]); // eslint-disable-line react-hooks/exhaustive-deps

  // The Dashboard asks for its numbers on opening, for a new range, and again
  // whenever the events change (one ends, results are corrected).
  const onDashboard = route.page === 'dashboard' && isOrganizer && !subEventId && status === 'live';
  useEffect(() => {
    if (onDashboard) live.requestDashboard(dashboardRange);
  }, [onDashboard, dashboardRange, events]); // eslint-disable-line react-hooks/exhaustive-deps

  // Members & Guests shows each person's games: asked for on opening, and
  // again when the events or the roster change.
  const onMembersPage = route.page === 'members' && isOrganizer && !subEventId && status === 'live';
  useEffect(() => {
    if (onMembersPage) live.requestMemberStats();
  }, [onMembersPage, events, live.members]); // eslint-disable-line react-hooks/exhaustive-deps

  // The homepage (and Open Plays) shows the overall rankings: asked for on
  // arriving, for a new period, and again whenever the events change.
  const onEventsList = route.page === 'home' || route.page === 'open-plays';
  const rankingsReady = onEventsList && !routeId && status === 'live';
  useEffect(() => {
    if (rankingsReady) live.requestRankings(rankingsRange);
  }, [rankingsReady, rankingsRange, events]); // eslint-disable-line react-hooks/exhaustive-deps

  // A newly created event opens straight away.
  useEffect(() => {
    if (live.createdId) goTo('event', live.createdId);
  }, [live.createdId]);

  // Visitors opening a live event with open slots get the registration popup
  // once; admins add players directly instead. Events open for registration
  // show their details page with a Register button instead.
  useEffect(() => {
    if (!showEvent || !isLive || !state || isOrganizer || authPending) return;
    if (live.myRegistration || !hasSlots || wasPrompted(currentEvent.id)) return;
    markPrompted(currentEvent.id);
    setRegisterOpen(true);
  }, [showEvent, currentEvent?.id, isLive, Boolean(state), isOrganizer, authPending]); // eslint-disable-line react-hooks/exhaustive-deps

  // Registration closes when the event stops taking sign-ups (or ends, for
  // admins managing a draft's list), or on leaving it.
  const canManage = isOrganizer && currentEvent?.status !== 'ended';
  useEffect(() => {
    if (!showEvent || !(canSignUp || canManage)) setRegisterOpen(false);
  }, [canSignUp, canManage, showEvent, currentEvent?.id]);

  // Signing up from the landing page ends on leaving it, or if the event
  // stops taking sign-ups.
  const signupEvent = events?.find((e) => e.id === registerFor);
  useEffect(() => {
    if (registerFor && (routeId || (events && !takesRegistrations(signupEvent)))) setRegisterFor(null);
  }, [registerFor, routeId, signupEvent?.status, Boolean(events)]); // eslint-disable-line react-hooks/exhaustive-deps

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
      isSubOrganizer={Boolean(subEventId)}
      current={route.page}
      onNavigate={(page) => navigate(page)}
      onLogout={() => {
        organizer.lock();
        navigate('home');
      }}
    />
  );

  // The popup, on the event's screen or over the landing page.
  const signingUpHere = registerFor && currentEvent?.id === registerFor;
  const registration = (registerOpen || signingUpHere) && state && (
    <RegistrationModal
      event={currentEvent}
      players={players}
      onCourtIds={new Map(state.courts.flatMap((c) => (c.playerIds ?? []).map((id) => [id, courtLabel(c)])))}
      myRegistration={live.myRegistration}
      isOrganizer={isOrganizer}
      notice={notice}
      newcomerNickname={live.newcomerNickname}
      nicknameMatches={live.nicknameMatches}
      onLookup={live.lookupNickname}
      onRegister={live.register}
      onUnregister={live.unregister}
      waitlist={waitlistOf(state)}
      onMoveToWaitlist={
        isOrganizer ? (playerId) => live.dispatch({ type: 'MOVE_TO_WAITLIST', playerId }) : null
      }
      onPromote={isOrganizer ? (playerId) => live.dispatch({ type: 'PROMOTE_PLAYER', playerId }) : null}
      onClose={() => {
        setRegisterOpen(false);
        setRegisterFor(null);
      }}
    />
  );

  if (adminOnly && isOrganizer) {
    return (
      <AdminPage {...ADMIN_PAGE_TEXT[route.page]} status={status} menu={menu} notice={noticeBar}>
        {/* The other pages show their "Nothing here yet" card for now. */}
        {route.page === 'dashboard' ? (
          <DashboardPage
            range={dashboardRange}
            onRange={(range) => {
              setDashboardRange(range);
              writeRange(range);
            }}
            data={live.dashboard?.range === dashboardRange ? live.dashboard.data : null}
            onOpenEvent={open}
            onOpenPlays={() => navigate('open-plays')}
            onMembers={() => navigate('members')}
          />
        ) : route.page === 'members' ? (
          <MembersPage
            members={live.members}
            stats={live.memberStats}
            onAdd={live.addMember}
            onUpdate={live.updateMember}
            onDelete={live.deleteMember}
          />
        ) : route.page === 'super-settings' ? (
          <SuperSettings
            events={events}
            openId={inspectId}
            state={currentEvent?.id === inspectId ? state : null}
            onToggle={setInspectId}
            onEditResult={(matchId, scores) =>
              live.dispatch({ type: 'EDIT_RESULT', matchId, scores, editedAt: new Date().toISOString() })
            }
            onDelete={live.deleteEvent}
            showChanges={organizer.isOwner}
          />
        ) : undefined}
      </AdminPage>
    );
  }

  if (!routed) {
    return (
      <>
        <Landing
          events={events}
          liveState={isLive ? state : null}
          status={status}
          organizer={organizer}
          notice={noticeBar}
          onOpen={open}
          onRegister={!isOrganizer ? setRegisterFor : null}
          onCreate={live.createEvent}
          menu={menu || null}
          rankings={live.rankings?.range === rankingsRange ? live.rankings.data : null}
          rankingsRange={rankingsRange}
          onRankingsRange={setRankingsRange}
        />
        {signingUpHere && registration}
      </>
    );
  }

  const eventBar = (
    <EventBar
      events={events}
      currentEvent={routed}
      playerCount={players.length}
      inPlayCount={state ? state.courts.filter(isPlaying).length : 0}
      isOrganizer={isOrganizer}
      isSubOrganizer={Boolean(subEventId)}
      subPasscode={live.subPasscodes[routed.id] ?? null}
      takenPasscodes={Object.entries(live.subPasscodes)
        .filter(([id]) => id !== routed.id)
        .map(([, code]) => code)}
      onSetSubPasscode={isOrganizer && !subEventId ? live.setSubPasscode : null}
      onUpdate={live.updateEvent}
      onOpenRegistration={live.openRegistration}
      onCloseRegistration={live.closeRegistration}
      onStart={live.startEvent}
      onEnd={live.endEvent}
      onReopen={live.reopenEvent}
      onFinishEditing={live.finishEditing}
      onBackToRegistration={live.backToRegistration}
      onRegister={!isOrganizer ? () => setRegisterOpen(true) : null}
      onManageRegistrations={isOrganizer ? () => setRegisterOpen(true) : null}
    />
  );

  const nav = (
    <EventNav
      event={routed}
      onBack={subEventId ? null : () => navigate(eventsPage)}
      menu={menu || null}
    />
  );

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

  // Visitors get the event's details page until it starts.
  if (!isOrganizer && currentEvent.status === 'open') {
    return (
      <>
        <EventDetails
          event={currentEvent}
          players={players}
          waitlist={waitlistOf(state)}
          nav={nav}
          notice={noticeBar}
          myRegistration={live.myRegistration}
          onRegister={() => setRegisterOpen(true)}
        />
        {registration}
      </>
    );
  }

  // The owner's private list, on events that aren't over.
  const ownerQuickAdd = organizer.isOwner && ['draft', 'open', 'live'].includes(currentEvent.status) && (
    <OwnerQuickAdd
      members={live.members}
      ownerIds={live.ownerList}
      players={Object.values(state.players).filter((p) => !p.removed)}
      capacity={currentEvent.capacity}
      taking={players.length}
      onRegister={live.registerMany}
      onChangeList={live.setOwnerList}
    />
  );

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
            {(() => {
              const kind = currentEvent.editing ? 'editing' : currentEvent.status;
              return (
                BANNERS[kind] && (
                  <p className={`event-banner event-banner-${kind}`}>{BANNERS[kind]}</p>
                )
              );
            })()}
            {currentEvent.status === 'open' && <EventInfo event={currentEvent} />}
            {noticeBar}
          </>
        }
      />
      {registration}
      {ownerQuickAdd}
    </>
  );
}
