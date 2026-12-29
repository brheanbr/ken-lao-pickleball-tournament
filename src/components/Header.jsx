import OrganizerLogin from './OrganizerLogin';
import { CLUB, clubTitle } from '../club';

const CONNECTION_LABELS = {
  connecting: 'Connecting…',
  offline: 'Reconnecting…',
};

const EVENT_LABELS = {
  live: 'Live',
  draft: 'Draft',
  open: 'Open for registration',
  ended: 'Ended',
  none: 'No live event',
};

/**
 * Brand, the event's status and name, its stats (when an event is open) and
 * the admin sign-in. `status` is the connection; `eventStatus` the event's.
 */
export default function Header({
  playerCount,
  capacity,
  activeCourts,
  totalCourts,
  matchesPlayed,
  status,
  eventStatus = 'live',
  eventName,
  organizer,
  onReset,
}) {
  // While disconnected, that matters more than the event's status.
  const shown = status === 'live' ? eventStatus : status;
  const label = CONNECTION_LABELS[shown] ?? EVENT_LABELS[shown];
  const hasStats = playerCount != null;

  return (
    <header className="header">
      <div className="header-brand">
        <img
          src={CLUB.logo}
          alt={`${clubTitle} logo`}
          className="header-logo"
        />
        <div className="header-title">
          <p className={`eyebrow eyebrow-${shown}`} role="status">
            {label}
            {organizer?.isOrganizer && (organizer.subEventId ? ' · Sub-organizer' : ' · Admin')}
          </p>
          <h1>
            {CLUB.name} <span className="accent">{CLUB.sport}</span>
          </h1>
          {eventName && <p className="event-name">{eventName}</p>}
        </div>
      </div>

      <div className="header-stats">
        {hasStats && (
          <>
            <Stat label="Players" value={capacity ? `${playerCount}/${capacity}` : playerCount} />
            <Stat label="Courts in play" value={`${activeCourts}/${totalCourts}`} />
            <Stat label="Matches played" value={matchesPlayed} />
          </>
        )}
        {/* Signed-in admins sign out from their menu instead. */}
        {(onReset || (organizer && !organizer.isOrganizer)) && (
          <div className="header-actions">
            {onReset && (
              <button className="ghost reset-button" onClick={onReset}>
                Reset Event
              </button>
            )}
            {organizer && !organizer.isOrganizer && <OrganizerLogin organizer={organizer} />}
          </div>
        )}
      </div>
    </header>
  );
}

function Stat({ label, value }) {
  return (
    <div className="stat">
      <span className="stat-value">{value}</span>
      <span className="stat-label">{label}</span>
    </div>
  );
}
