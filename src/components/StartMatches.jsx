import { useState } from 'react';
import ConfirmDialog from './ConfirmDialog';

/**
 * Shown while an event's matches haven't started: courts stay empty so
 * registrations can still be changed. Admins (`onStart`) start matches here;
 * everyone else sees that play hasn't begun.
 */
export default function StartMatches({ waiting, courts, onStart }) {
  const [isConfirming, setIsConfirming] = useState(false);

  if (!onStart) {
    return <p className="start-matches">Matches haven&apos;t started yet.</p>;
  }

  return (
    <div className="start-matches">
      <p>Courts stay empty until you start matches, so registrations can still be changed.</p>
      <button onClick={() => setIsConfirming(true)} disabled={courts === 0 || waiting < 4}>
        Start matches
      </button>
      {courts === 0 ? (
        <p className="dialog-note">Add a court first.</p>
      ) : (
        waiting < 4 && <p className="dialog-note">Needs at least 4 players waiting.</p>
      )}

      {isConfirming && (
        <ConfirmDialog
          title="Start matches?"
          confirmLabel="Start matches"
          onConfirm={() => {
            onStart();
            setIsConfirming(false);
          }}
          onCancel={() => setIsConfirming(false)}
        >
          <p className="dialog-text">
            The first matchups are called up to the courts now, and courts keep filling from
            Up Next from then on.
          </p>
          <p className="dialog-note">
            Visitors can&apos;t delete the registration of someone on a court.
          </p>
        </ConfirmDialog>
      )}
    </div>
  );
}
