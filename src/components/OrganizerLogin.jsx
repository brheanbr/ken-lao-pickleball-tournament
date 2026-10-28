import { useEffect, useState } from 'react';
import ConfirmDialog from './ConfirmDialog';

/**
 * The header button that switches between viewing and organizing. Viewers
 * open a passcode dialog; a signed-in organizer can lock the controls again.
 */
export default function OrganizerLogin({ organizer }) {
  const { isOrganizer, authPending, authError, unlock, lock } = organizer;
  const [isOpen, setIsOpen] = useState(false);
  const [pin, setPin] = useState('');

  // Close once the server accepts the passcode.
  useEffect(() => {
    if (isOrganizer) {
      setIsOpen(false);
      setPin('');
    }
  }, [isOrganizer]);

  if (isOrganizer) {
    return (
      <button className="ghost" onClick={lock}>
        Logout
      </button>
    );
  }

  function handleSubmit(event) {
    event?.preventDefault();
    if (pin && !authPending) unlock(pin);
  }

  return (
    <>
      <button className="ghost" onClick={() => setIsOpen(true)}>
        Admin
      </button>
      {isOpen && (
        <ConfirmDialog
          title="Admin login"
          confirmLabel={authPending ? 'Checking…' : 'Login'}
          confirmDisabled={!pin || authPending}
          focusConfirm={false}
          onConfirm={handleSubmit}
          onCancel={() => setIsOpen(false)}
        >
          <form className="organizer-form" onSubmit={handleSubmit}>
            <p className="dialog-note">
              Enter the admin passcode to add players, run courts and record results.
            </p>
            <input
              type="password"
              autoComplete="current-password"
              aria-label="Admin passcode"
              placeholder="Passcode"
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              autoFocus
            />
            {authError && <p className="hint">{authError}</p>}
          </form>
        </ConfirmDialog>
      )}
    </>
  );
}
