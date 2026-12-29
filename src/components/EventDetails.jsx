import { formatEventDate } from '../utils/eventDate';
import { formatFee } from '../utils/eventInfo';
import { initials } from '../utils/initials';
import MemberBadge from './MemberBadge';
import { CLUB, clubTitle } from '../club';

/**
 * What visitors see when they open an event that's open for registration:
 * the details the organizer gave (description, fee, how to pay), open spots
 * with a Register button, and who's going, each tagged Member or Guest. Once
 * it's full, signing up joins the waitlist (shown in sign-up order).
 */
export default function EventDetails({
  event,
  players,
  waitlist = [],
  nav,
  notice,
  myRegistration,
  onRegister,
}) {
  const left = Math.max(0, event.capacity - players.length);
  const full = left === 0;
  const myPlace = waitlist.findIndex((p) => p.id === myRegistration?.playerId) + 1;
  const fill = Math.min(100, (players.length / event.capacity) * 100);

  return (
    <main className="app event-details-page view-enter">
      <div className="details-brand">
        <img src={CLUB.logo} alt={`${clubTitle} logo`} />
        <span>
          {CLUB.name} <span className="accent">{CLUB.sport}</span>
        </span>
      </div>
      {nav}

      <header className="details-hero">
        <span className="event-status event-status-open">Open for registration</span>
        <h1>{event.name}</h1>
        <p className="details-meta">
          <span>📅 {formatEventDate(event.startsAt)}</span>
          {event.location && <span>📍 {event.location}</span>}
          {event.courts > 0 && <span>🏟 {event.courts} {event.courts === 1 ? 'court' : 'courts'}</span>}
          <span className={event.fee > 0 ? 'fee-chip' : 'fee-chip fee-free'}>{formatFee(event.fee ?? 0)}</span>
        </p>
      </header>

      {notice}

      <div className="details-layout">
        <div className="details-main">
          <EventInfo event={event} />

          <section className="details-card" aria-labelledby="going-heading">
            <h2 id="going-heading">
              Who&apos;s going <span className="count">{players.length}</span>
            </h2>
            {players.length ? (
              <ul className="going-list">
                {players.map((player) => (
                  <li key={player.id}>
                    <span className={`person-avatar person-avatar-${player.memberType ?? 'member'}`} aria-hidden="true">
                      {initials(player.name)}
                    </span>
                    <span className="going-name">
                      {player.name}
                      {myRegistration?.playerId === player.id && <span className="you"> (you)</span>}
                    </span>
                    <MemberBadge type={player.memberType} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="empty">No one yet. Be the first to sign up!</p>
            )}
          </section>

          {waitlist.length > 0 && (
            <section className="details-card" aria-labelledby="waitlist-heading">
              <h2 id="waitlist-heading">
                Waitlist <span className="count">{waitlist.length}</span>
              </h2>
              <p className="ss-hint">In sign-up order: the organizer moves people in if a spot opens.</p>
              <ol className="going-list waitlist-list">
                {waitlist.map((player, i) => (
                  <li key={player.id}>
                    <span className="waitlist-place">#{i + 1}</span>
                    <span className="going-name">
                      {player.name}
                      {myRegistration?.playerId === player.id && <span className="you"> (you)</span>}
                    </span>
                    <MemberBadge type={player.memberType} />
                  </li>
                ))}
              </ol>
            </section>
          )}
        </div>

        <aside className="details-card signup-card" aria-label="Sign up">
          <p className="signup-fee">
            {formatFee(event.fee ?? 0)}
            {event.fee > 0 && <span> per player</span>}
          </p>
          <div className="capacity">
            <div className="capacity-label">
              <span>
                {players.length}/{event.capacity} signed up
              </span>
              <span>
                {full
                  ? `Full${waitlist.length ? ` · ${waitlist.length} on the waitlist` : ''}`
                  : `${left} ${left === 1 ? 'spot' : 'spots'} left`}
              </span>
            </div>
            <div
              className="capacity-bar capacity-bar-open"
              role="progressbar"
              aria-label="Spots taken"
              aria-valuemin={0}
              aria-valuemax={event.capacity}
              aria-valuenow={players.length}
            >
              <span style={{ width: `${fill}%` }} />
            </div>
          </div>
          {myRegistration &&
            (myPlace ? (
              <p className="waitlist-banner">
                You&apos;re on the waitlist (#{myPlace}) as <strong>{myRegistration.name}</strong>.
              </p>
            ) : (
              <p className="signup-done">
                ✓ You&apos;re registered as <strong>{myRegistration.name}</strong>.
              </p>
            ))}
          {full && !myRegistration && (
            <p className="waitlist-banner">
              <strong>This event is full.</strong> Sign up to join the waitlist.
            </p>
          )}
          {onRegister && (
            <button className={myRegistration ? 'ghost' : undefined} onClick={onRegister}>
              {myRegistration ? 'Registrations' : full ? 'Join waitlist' : 'Register'}
            </button>
          )}
        </aside>
      </div>
    </main>
  );
}

/**
 * The organizer's description, fee and how to pay, when there are any.
 * Also shown to admins on an event's screen while it's open for registration.
 */
export function EventInfo({ event }) {
  const hasPayment = event.fee > 0 || event.paymentInfo;
  if (!event.description && !hasPayment) return null;

  return (
    <section className="details-card event-info" aria-label="About this event">
      {event.description && (
        <>
          <h2>About this event</h2>
          <p className="details-description">{event.description}</p>
        </>
      )}
      {hasPayment && (
        <div className="payment-box">
          <span className="payment-icon" aria-hidden="true">
            ₱
          </span>
          <span>
            <strong>{event.fee > 0 ? `${formatFee(event.fee)} per player` : 'Free'}</strong>
            {event.paymentInfo && <span className="payment-how">{event.paymentInfo}</span>}
          </span>
        </div>
      )}
    </section>
  );
}
