import ThemeToggle from './ThemeToggle';

/**
 * Sticks to the top of an event's screen, so the way back to all events is
 * always in reach, even far down the leaderboard. Admins' menu sits on the
 * right. A sub-organizer, who only has the one event, gets no way back
 * (`onBack` is null).
 */
export default function EventNav({ event, onBack, menu = null }) {
  return (
    <nav className="event-nav" aria-label="Event navigation">
      {onBack && (
        <button className="event-nav-back" onClick={onBack}>
          <span aria-hidden="true">←</span> All events
        </button>
      )}
      {event && (
        <span className="event-nav-title">
          {event.status === 'live' && <span className="live-dot" aria-hidden="true" />}
          <span className="event-nav-name">{event.name}</span>
        </span>
      )}
      <span className="event-nav-menu">
        <ThemeToggle />
        {menu}
      </span>
    </nav>
  );
}
