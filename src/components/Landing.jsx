import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { formatEventDate } from '../utils/eventDate';
import { formatFee } from '../utils/eventInfo';
import { isTakingPart } from '../state/tournamentReducer';
import { initials } from '../utils/initials';
import { joinNames, podiumGroups } from '../utils/leaderboard';
import EventForm from './EventForm';
import OrganizerLogin from './OrganizerLogin';
import TopBar from './TopBar';
import Medal from './Medal';

const newestFirst = (a, b) => b.startsAt.localeCompare(a.startsAt);
const soonestFirst = (a, b) => a.startsAt.localeCompare(b.startsAt);

// Medal colours by place; the card shows them silver, gold, bronze (podiumGroups).
const MEDALS = ['gold', 'silver', 'bronze'];
const PLACES = ['1st', '2nd', '3rd'];

const winPercent = ({ wins, losses }) =>
  wins + losses ? Math.round((wins / (wins + losses)) * 100) : 0;

/**
 * Past events grouped by the month they were held, newest month first.
 * Event times are local "YYYY-MM-DDTHH:mm" strings, so the month is the
 * first seven characters.
 */
function byMonth(events) {
  const months = new Map();
  for (const event of events) {
    const key = event.startsAt.slice(0, 7);
    if (!months.has(key)) months.set(key, []);
    months.get(key).push(event);
  }
  return [...months].map(([key, monthEvents]) => {
    const [year, month] = key.split('-').map(Number);
    const label = new Date(year, month - 1, 1).toLocaleDateString([], {
      month: 'long',
      year: 'numeric',
    });
    return { key, label, events: monthEvents };
  });
}

/**
 * The first screen visitors see: the live event up top, then past events
 * with each one's top three. Picking an event opens its full screen.
 * For admins it's the Open Plays page: they also see drafts, create new
 * events, and get their `menu` in place of the sign-in button.
 *
 * `liveState` is the live event's game state, when it's loaded.
 */
export default function Landing({
  events,
  liveState,
  status,
  organizer,
  notice,
  onOpen,
  onRegister,
  onCreate,
  menu = null,
}) {
  const [creating, setCreating] = useState(false);
  const { isOrganizer } = organizer;
  const live = events.find((e) => e.status === 'live');
  const drafts = events.filter((e) => e.status === 'draft').sort(newestFirst);
  const upcoming = events.filter((e) => e.status === 'open').sort(soonestFirst);
  const past = events.filter((e) => e.status === 'ended').sort(newestFirst);

  return (
    <main className="app landing">
      <TopBar status={status}>{menu ?? <OrganizerLogin organizer={organizer} />}</TopBar>

      {isOrganizer ? (
        <header className="admin-page-head open-plays-head">
          <div>
            <p className="admin-page-kicker">Admin</p>
            <h1>Open Plays</h1>
            <p className="admin-page-description">
              The live event, drafts and past events. Open one to run it or see its results.
            </p>
          </div>
          {/* Big and beside the title; on phones a floating button too (below). */}
          <button className="new-event-button" onClick={() => setCreating(true)}>
            <span aria-hidden="true">＋</span> New event
          </button>
        </header>
      ) : (
        <header className="landing-hero">
          <p className="landing-kicker">Doubles · Open play · Live results</p>
          <h1>
            Rally up. <span className="landing-gradient">Play on.</span>
          </h1>
          <p className="landing-tagline">
            Fair rotations, balanced teams and a live leaderboard, from the first serve to the
            final point.
          </p>
        </header>
      )}

      {notice}

      <section className="landing-section" aria-labelledby="live-heading">
        <h2 id="live-heading" className="landing-heading">
          Live now
        </h2>
        {live ? (
          <LiveCard event={live} state={liveState} onOpen={onOpen} onRegister={onRegister} />
        ) : (
          <div className="live-card live-card-empty">
            <h3>No event is live right now</h3>
            <p className="empty">
              {past.length
                ? 'Check back soon. Relive past events below.'
                : isOrganizer
                  ? 'Create an event to get started.'
                  : 'Check back soon.'}
            </p>
          </div>
        )}
      </section>

      {upcoming.length > 0 && (
        <UpcomingCarousel events={upcoming} onOpen={onOpen} onRegister={onRegister} />
      )}

      {isOrganizer && drafts.length > 0 && (
        <section className="landing-section" aria-labelledby="drafts-heading">
          <h2 id="drafts-heading" className="landing-heading">
            Drafts <span className="landing-heading-note">Only admins can see these</span>
          </h2>
          <div className="event-grid">
            {drafts.map((event) => (
              <button key={event.id} className="event-card event-card-draft" onClick={() => onOpen(event.id)}>
                <EventCardHead event={event} />
                <span className="event-card-meta">Capacity {event.capacity}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="landing-section" aria-labelledby="past-heading">
        <h2 id="past-heading" className="landing-heading">
          Past events
        </h2>
        {past.length ? (
          byMonth(past).map((month) => (
            <section key={month.key} className="month-group" aria-labelledby={`month-${month.key}`}>
              <h3 id={`month-${month.key}`} className="month-divider">
                <span>{month.label}</span>
                <span className="month-count">
                  {month.events.length} {month.events.length === 1 ? 'event' : 'events'}
                </span>
              </h3>
              <div className="event-grid">
                {month.events.map((event) => (
                  <PastCard key={event.id} event={event} onOpen={onOpen} />
                ))}
              </div>
            </section>
          ))
        ) : (
          <p className="empty">Finished events and their winners will show up here.</p>
        )}
      </section>

      {/* Rendered on the body: the page's entrance animation would otherwise
          pin this "fixed" button to the page instead of the screen. */}
      {isOrganizer &&
        createPortal(
          <button className="new-event-fab" onClick={() => setCreating(true)} aria-label="New event">
            <span aria-hidden="true">＋</span>
          </button>,
          document.body
        )}

      {creating && (
        <EventForm
          onSave={(details) => {
            onCreate(details);
            setCreating(false);
          }}
          onCancel={() => setCreating(false)}
        />
      )}
    </main>
  );
}

function LiveCard({ event, state, onOpen, onRegister }) {
  const players = state
    ? Object.values(state.players).filter(isTakingPart).length
    : (event.signups ?? null);
  const full = players != null && players >= event.capacity;
  const fill = players == null ? 0 : Math.min(100, (players / event.capacity) * 100);

  return (
    <article className="live-card">
      <div className="live-card-body">
        <span className="live-pill">
          <span className="live-dot" aria-hidden="true" />
          Live
        </span>
        <h3 className="live-card-title">{event.name}</h3>
        <p className="live-card-details">
          {event.location && <span>📍 {event.location}</span>}
          <span>📅 {formatEventDate(event.startsAt)}</span>
          {state && <span>🏓 {state.matchHistory.length} matches played</span>}
        </p>
        {players != null && (
          <div className="capacity">
            <div className="capacity-label">
              <span>
                {players}/{event.capacity} players
              </span>
              <span>
                {full
                  ? `Full${event.waitlisted ? ` · ${event.waitlisted} on waitlist` : ''}`
                  : `${event.capacity - players} spots left`}
              </span>
            </div>
            <div
              className="capacity-bar"
              role="progressbar"
              aria-label="Spots taken"
              aria-valuemin={0}
              aria-valuemax={event.capacity}
              aria-valuenow={players}
            >
              <span style={{ width: `${fill}%` }} />
            </div>
          </div>
        )}
      </div>
      <div className="live-card-actions">
        <button onClick={() => onOpen(event.id)}>Watch live →</button>
        {onRegister && (
          <button className="ghost" onClick={() => onRegister(event.id)}>
            {full ? 'Join waitlist' : 'Register'}
          </button>
        )}
      </div>
    </article>
  );
}

function EventCardHead({ event }) {
  return (
    <span className="event-card-head">
      <span className="event-card-title">{event.name}</span>
      <span className="event-card-meta">
        {formatEventDate(event.startsAt)}
        {event.location && ` · ${event.location}`}
      </span>
    </span>
  );
}

function PastCard({ event, onOpen }) {
  const { podium = [], players, matches } = event.results ?? {};
  // Podiums saved before ties existed have no place: their order is the place.
  const groups = podiumGroups(podium.map((p, i) => ({ player: p, place: p.place ?? i })));

  return (
    <button className="event-card" onClick={() => onOpen(event.id)}>
      <EventCardHead event={event} />
      {podium.length ? (
        <span className="podium" aria-label="Top players">
          {groups.map(({ place, players: [p, ...rest] }) => {
            const names = joinNames([p, ...rest]);
            return (
              <span key={place} className={`podium-spot podium-${MEDALS[place]}`}>
                <span className={rest.length ? 'podium-avatar podium-avatar-shared' : 'podium-avatar'} aria-hidden="true">
                  {rest.length ? [p, ...rest].map((x) => initials(x.name)[0]).join('&') : initials(p.name)}
                  <Medal place={place} />
                </span>
                <span className={rest.length ? 'podium-name podium-name-shared' : 'podium-name'} title={names}>
                  <span className="visually-hidden">{PLACES[place]}: </span>
                  {names}
                </span>
                <span className="podium-stats">
                  {rest.every((x) => x.wins === p.wins && x.losses === p.losses) && (
                    <span className="podium-wl">
                      <span className="wins">{p.wins}W</span>
                      <span className="losses">{p.losses}L</span>
                    </span>
                  )}
                  <span className="podium-rate">{winPercent(p)}% wins</span>
                </span>
                <span className="podium-step" aria-hidden="true">
                  {PLACES[place]}
                </span>
              </span>
            );
          })}
        </span>
      ) : (
        <span className="event-card-empty">No matches were recorded.</span>
      )}
      <span className="event-card-footer">
        <span>
          {players != null && `${players} players · ${matches} matches`}
        </span>
        <span className="event-card-cta">Match Results →</span>
      </span>
    </button>
  );
}

/** "Today", "Tomorrow", "In 5 days" for a local "YYYY-MM-DDTHH:mm" start. */
export function daysUntil(startsAt, now = new Date()) {
  const start = new Date(startsAt);
  const days = Math.round(
    (new Date(start.getFullYear(), start.getMonth(), start.getDate()) -
      new Date(now.getFullYear(), now.getMonth(), now.getDate())) /
      86_400_000
  );
  if (days < 0) return 'Date passed';
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  return `In ${days} days`;
}

/**
 * Events open for registration, soonest first, as a swipeable row of cards
 * with arrows and dots. Each card can be opened, and visitors can register
 * straight from it.
 */
function UpcomingCarousel({ events, onOpen, onRegister }) {
  const trackRef = useRef(null);
  const [index, setIndex] = useState(0);
  const [canScroll, setCanScroll] = useState(false);

  const step = () => {
    const card = trackRef.current?.firstElementChild;
    return card ? card.offsetWidth + 16 : 0;
  };

  const update = () => {
    const track = trackRef.current;
    if (!track) return;
    setCanScroll(track.scrollWidth > track.clientWidth + 1);
    const atEnd = track.scrollLeft + track.clientWidth >= track.scrollWidth - 2;
    setIndex(atEnd ? events.length - 1 : Math.round(track.scrollLeft / (step() || 1)));
  };

  useEffect(() => {
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [events.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const scrollTo = (i) => trackRef.current?.scrollTo({ left: i * step(), behavior: 'smooth' });

  return (
    <section className="landing-section upcoming" aria-labelledby="upcoming-heading">
      <div className="upcoming-head">
        <h2 id="upcoming-heading" className="landing-heading">
          Open for registration <span className="upcoming-count">{events.length}</span>
        </h2>
        {canScroll && (
          <span className="carousel-arrows">
            <button
              className="carousel-arrow"
              onClick={() => scrollTo(index - 1)}
              disabled={index === 0}
              aria-label="Previous event"
            >
              ←
            </button>
            <button
              className="carousel-arrow"
              onClick={() => scrollTo(index + 1)}
              disabled={index >= events.length - 1}
              aria-label="Next event"
            >
              →
            </button>
          </span>
        )}
      </div>

      <ul className="carousel-track" ref={trackRef} onScroll={update}>
        {events.map((event) => (
          <UpcomingCard key={event.id} event={event} onOpen={onOpen} onRegister={onRegister} />
        ))}
      </ul>

      {canScroll && (
        <div className="carousel-dots">
          {events.map((event, i) => (
            <button
              key={event.id}
              className={i === index ? 'carousel-dot is-active' : 'carousel-dot'}
              onClick={() => scrollTo(i)}
              aria-label={`Show ${event.name}`}
              aria-current={i === index ? 'true' : undefined}
            />
          ))}
        </div>
      )}
    </section>
  );
}

function UpcomingCard({ event, onOpen, onRegister }) {
  const start = new Date(event.startsAt);
  const signups = event.signups ?? 0;
  const left = Math.max(0, event.capacity - signups);
  const full = left === 0;
  const fill = Math.min(100, (signups / event.capacity) * 100);

  return (
    <li className="upcoming-card">
      <div className="upcoming-top">
        <span className="date-tile" aria-hidden="true">
          <span className="date-tile-month">{start.toLocaleDateString([], { month: 'short' })}</span>
          <span className="date-tile-day">{start.getDate()}</span>
        </span>
        <span className="upcoming-when">
          <span className="upcoming-soon">{daysUntil(event.startsAt)}</span>
          <span>
            {start.toLocaleDateString([], { weekday: 'long' })} ·{' '}
            {start.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
          </span>
        </span>
      </div>

      <button className="upcoming-title" onClick={() => onOpen(event.id)}>
        {event.name}
      </button>
      <span className={event.fee > 0 ? 'fee-chip upcoming-fee' : 'fee-chip fee-free upcoming-fee'}>
        {formatFee(event.fee ?? 0)}
      </span>
      <p className="upcoming-meta">
        {event.location ? `📍 ${event.location}` : formatEventDate(event.startsAt)}
        {event.courts > 0 && ` · ${event.courts} ${event.courts === 1 ? 'court' : 'courts'}`}
      </p>

      <div className="capacity">
        <div className="capacity-label">
          <span>
            {signups}/{event.capacity} signed up
          </span>
          <span>
            {full
              ? `Full${event.waitlisted ? ` · ${event.waitlisted} on waitlist` : ''}`
              : `${left} ${left === 1 ? 'spot' : 'spots'} left`}
          </span>
        </div>
        <div
          className="capacity-bar capacity-bar-open"
          role="progressbar"
          aria-label={`Spots taken for ${event.name}`}
          aria-valuemin={0}
          aria-valuemax={event.capacity}
          aria-valuenow={signups}
        >
          <span style={{ width: `${fill}%` }} />
        </div>
      </div>

      <div className="upcoming-actions">
        {onRegister && (
          <button
            className={full ? 'ghost' : undefined}
            onClick={() => onRegister(event.id)}
            aria-label={`${full ? 'Join the waitlist for' : 'Register for'} ${event.name}`}
          >
            {full ? 'Join waitlist' : 'Register'}
          </button>
        )}
        <button className="ghost" onClick={() => onOpen(event.id)} aria-label={`Details for ${event.name}`}>
          Details
        </button>
      </div>
    </li>
  );
}
