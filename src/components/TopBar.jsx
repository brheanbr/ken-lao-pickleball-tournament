import ThemeToggle from './ThemeToggle';

/**
 * The slim bar at the top of the landing and organizer pages: brand on the
 * left; connection status, any actions and the sign-in or menu on the right.
 */
export default function TopBar({ status = 'live', children }) {
  return (
    <nav className="landing-nav" aria-label="Top">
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
        <ThemeToggle />
        {children}
      </span>
    </nav>
  );
}
