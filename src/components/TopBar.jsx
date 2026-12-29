import ThemeToggle from './ThemeToggle';
import { CLUB } from '../club';

/**
 * The slim bar at the top of the landing and organizer pages: brand on the
 * left; connection status, any actions and the sign-in or menu on the right.
 */
export default function TopBar({ status = 'live', children }) {
  return (
    <nav className="landing-nav" aria-label="Top">
      <span className="landing-brand">
        <img src={CLUB.logo} alt="" className="landing-logo" />
        <span>
          {CLUB.name} <span className="accent">{CLUB.sport}</span>
        </span>
      </span>
      <span className="landing-nav-actions">
        {status !== 'live' && (
          <span className="eyebrow eyebrow-offline landing-connection" role="status">
            {status === 'offline' ? 'Reconnecting…' : 'Connecting…'}
          </span>
        )}
        <ThemeToggle />
        {children}
      </span>
    </nav>
  );
}
