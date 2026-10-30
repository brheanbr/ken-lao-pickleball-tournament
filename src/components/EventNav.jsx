/**
 * Sticks to the top of an event's screen, so the way back to all events is
 * always in reach, even far down the leaderboard.
 */
export default function EventNav({ event, onBack }) {
  return (
    <nav className="event-nav" aria-label="Event navigation">
      <button className="event-nav-back" onClick={onBack}>
        <span aria-hidden="true">←</span> All events
      </button>
      {event && (
        <span className="event-nav-title">
          {event.status === 'live' && <span className="live-dot" aria-hidden="true" />}
          <span className="event-nav-name">{event.name}</span>
        </span>
      )}
    </nav>
  );
}
