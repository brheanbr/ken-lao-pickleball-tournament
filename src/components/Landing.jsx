import { useState } from 'react';
import { formatEventDate } from '../utils/eventDate';
import EventForm from './EventForm';
import OrganizerLogin from './OrganizerLogin';

const newestFirst = (a, b) => b.startsAt.localeCompare(a.startsAt);

// Shown 2nd, 1st, 3rd so the winner stands in the middle, highest.
const PODIUM_ORDER = [1, 0, 2];
const MEDALS = ['gold', 'silver', 'bronze'];
const PLACES = ['1st', '2nd', '3rd'];

const initials = (name) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => [...word][0].toUpperCase())
    .join('');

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
 * The first screen everyone sees: the live event up top, then past events
 * with each one's top three. Picking an event opens its full screen.
 * Admins also see drafts here and create new events.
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
}) {
  const [creating, setCreating] = useState(false);
  const { isOrganizer } = organizer;
  const live = events.find((e) => e.status === 'live');
  const drafts = events.filter((e) => e.status === 'draft').sort(newestFirst);
  const past = events.filter((e) => e.status === 'ended').sort(newestFirst);

  return (
    <main className="app landing">
      <nav className="landing-nav">
        <span className="landing-brand">
          <img src="/skibidinks-logo.jpg" alt="" className="landing-logo" />
          <span>
            SKIBIDINKS <span className="accent">Pickleball</span>
          </span>
        </span>
        <span className="landing-nav-actions">
          {status !== 'live' && (
            <span className="eyebrow eyebrow-offline landing-connection" role="status">
              {status === 'offline' ? 'Reconnecting…' : 'Connecting…'}
            </span>
          )}
          {isOrganizer && (
            <button className="small" onClick={() => setCreating(true)}>
              + New event
            </button>
          )}
          <OrganizerLogin organizer={organizer} />
        </span>
      </nav>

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
  const players = state ? Object.values(state.players).filter((p) => !p.removed).length : null;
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
              <span>{full ? 'Full' : `${event.capacity - players} spots left`}</span>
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
            {full ? 'Registrations' : 'Register'}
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

  return (
    <button className="event-card" onClick={() => onOpen(event.id)}>
      <EventCardHead event={event} />
      {podium.length ? (
        <span className="podium" aria-label="Top players">
          {PODIUM_ORDER.filter((place) => podium[place]).map((place) => {
            const p = podium[place];
            return (
              <span key={place} className={`podium-spot podium-${MEDALS[place]}`}>
                <span className="podium-avatar" aria-hidden="true">
                  {initials(p.name)}
                  <Medal place={place} />
                </span>
                <span className="podium-name" title={p.name}>
                  <span className="visually-hidden">{PLACES[place]}: </span>
                  {p.name}
                </span>
                <span className="podium-stats">
                  <span className="podium-wl">
                    <span className="wins">{p.wins}W</span>
                    <span className="losses">{p.losses}L</span>
                  </span>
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
        <span className="event-card-cta">View results →</span>
      </span>
    </button>
  );
}

/** A small medal on a ribbon, numbered with the place. */
function Medal({ place }) {
  return (
    <svg className="medal" viewBox="0 0 24 30" aria-hidden="true">
      <path className="medal-ribbon" d="M6 0h5l3 9h-5zM18 0h-5l-3 9h5z" />
      <circle className="medal-disc" cx="12" cy="19" r="9" />
      <circle className="medal-ring" cx="12" cy="19" r="6.5" />
      <text x="12" y="22.6" textAnchor="middle">
        {place + 1}
      </text>
    </svg>
  );
}
