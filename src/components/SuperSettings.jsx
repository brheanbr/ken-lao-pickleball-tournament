import { useState } from 'react';
import { formatEventDate } from '../utils/eventDate';
import ConfirmDialog from './ConfirmDialog';
import MatchHistory from './MatchHistory';

const STATUS_LABELS = { live: 'Live', open: 'Open for registration', draft: 'Draft', ended: 'Ended' };

const FILTERS = [
  { id: 'all', label: 'All', test: () => true },
  { id: 'live', label: 'Live', test: (e) => e.status === 'live' },
  { id: 'open', label: 'Open', test: (e) => e.status === 'open' },
  { id: 'draft', label: 'Drafts', test: (e) => e.status === 'draft' },
  { id: 'ended', label: 'Past', test: (e) => e.status === 'ended' },
];

const newestFirst = (a, b) => b.startsAt.localeCompare(a.startsAt);
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * Every event in one place, for admins: open one to see and correct its match
 * results (on any event, even a past one), or delete it for good. Only one
 * event is open at a time, because its game state is loaded on demand.
 *
 * `state` is the open event's game state, once it has loaded.
 */
export default function SuperSettings({ events, openId, state, onToggle, onEditResult, onDelete }) {
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [deleting, setDeleting] = useState(null);

  const search = query.trim().toLowerCase();
  const { test } = FILTERS.find((f) => f.id === filter);
  const shown = events
    .filter((e) => test(e) && e.name.toLowerCase().includes(search))
    .sort(newestFirst);

  return (
    <div className="super-settings">
      <div className="members-toolbar">
        <input
          type="search"
          className="members-search"
          placeholder="Search events"
          aria-label="Search events"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="segmented ss-filters" role="group" aria-label="Show">
          {FILTERS.map((f) => (
            <button key={f.id} aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>
              {f.label} <span className="segmented-count">{events.filter(f.test).length}</span>
            </button>
          ))}
        </div>
      </div>

      {shown.length ? (
        <ul className="ss-list">
          {shown.map((event) => (
            <EventRow
              key={event.id}
              event={event}
              open={event.id === openId}
              state={event.id === openId ? state : null}
              onToggle={() => onToggle(event.id === openId ? null : event.id)}
              onEditResult={onEditResult}
              onDelete={() => setDeleting(event)}
            />
          ))}
        </ul>
      ) : (
        <p className="members-empty">
          {search ? `No events match “${query.trim()}”.` : 'No events here yet.'}
        </p>
      )}

      {deleting && (
        <DeleteEvent
          event={deleting}
          onConfirm={() => {
            onDelete(deleting.id);
            setDeleting(null);
          }}
          onCancel={() => setDeleting(null)}
        />
      )}
    </div>
  );
}

function EventRow({ event, open, state, onToggle, onEditResult, onDelete }) {
  const bodyId = `ss-${event.id}`;
  const matches = state?.matchHistory.length ?? event.results?.matches;
  const guestNames = new Set(
    Object.values(state?.players ?? {})
      .filter((p) => p.memberType === 'guest')
      .map((p) => p.name.toLowerCase())
  );

  return (
    <li className={open ? 'ss-event is-open' : 'ss-event'}>
      <button className="ss-head" aria-expanded={open} aria-controls={bodyId} onClick={onToggle}>
        <span className={`event-status event-status-${event.status}`}>
          {STATUS_LABELS[event.status]}
        </span>
        <span className="ss-title">
          <span className="ss-name">{event.name}</span>
          <span className="ss-meta">
            {formatEventDate(event.startsAt)}
            {event.location && ` · ${event.location}`}
          </span>
        </span>
        <span className="ss-numbers">
          <span>{plural(event.signups ?? 0, 'player')}</span>
          {matches !== undefined && <span>{plural(matches, 'match', 'matches')}</span>}
        </span>
        <span className="ss-chevron" aria-hidden="true">
          ›
        </span>
      </button>

      {open && (
        <div className="ss-body" id={bodyId}>
          {!state ? (
            <p className="empty">Loading {event.name}…</p>
          ) : (
            <>
              <div className="ss-stats">
                <Stat label="Players" value={event.signups ?? 0} />
                <Stat label="Matches" value={state.matchHistory.length} />
                <Stat label="Courts" value={state.courts.length} />
                <Stat label="Capacity" value={event.capacity} />
              </div>

              <section className="ss-section" aria-label={`Match history for ${event.name}`}>
                <h3>Match history</h3>
                <p className="ss-hint">
                  Tap ✎ to correct a result. Players&apos; records
                  {event.status === 'ended' ? ' and the podium' : ''} update to match.
                </p>
                <MatchHistory
                  matches={state.matchHistory}
                  guestNames={guestNames}
                  onEdit={onEditResult}
                />
              </section>

              <section className="ss-danger" aria-label="Delete event">
                <div>
                  <strong>Delete this event</strong>
                  <p>Its players, results and match history are removed for good.</p>
                </div>
                <button className="ghost small ss-delete" onClick={onDelete}>
                  Delete event
                </button>
              </section>
            </>
          )}
        </div>
      )}
    </li>
  );
}

function Stat({ label, value }) {
  return (
    <span className="ss-stat">
      <span className="ss-stat-value">{value}</span>
      <span className="ss-stat-label">{label}</span>
    </span>
  );
}

/** Deleting can't be undone, so the admin types the event's name to confirm. */
function DeleteEvent({ event, onConfirm, onCancel }) {
  const [typed, setTyped] = useState('');
  const matches = typed.trim() === event.name.trim();

  return (
    <ConfirmDialog
      title={`Delete “${event.name}”?`}
      confirmLabel="Delete event"
      confirmDisabled={!matches}
      focusConfirm={false}
      danger
      onConfirm={onConfirm}
      onCancel={onCancel}
    >
      <p className="dialog-text">
        This removes the event for everyone, with its players, results and match history. It
        can&apos;t be undone.
        {event.status === 'live' && ' It’s live right now: anyone watching is sent back to the events list.'}
      </p>
      <form
        className="event-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (matches) onConfirm();
        }}
      >
        <label>
          Type the event&apos;s name to confirm
          <input
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder={event.name}
            autoComplete="off"
            autoFocus
          />
        </label>
      </form>
    </ConfirmDialog>
  );
}
