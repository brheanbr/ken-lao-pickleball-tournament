import { useState } from 'react';
import { courtLabel, MAX_COURT_NAME, validCourtName } from '../state/tournamentReducer';
import ConfirmDialog from './ConfirmDialog';

/**
 * Asks for a court's number or name: when adding one (`court` null, starting
 * from the next free number) or renaming one. A number shows as "Court 7",
 * anything else as typed.
 */
export default function CourtForm({ courts, court = null, onSave, onCancel }) {
  const nextNumber = String(Math.max(0, ...courts.map((c) => c.id)) + 1);
  const [name, setName] = useState(() => (court ? (court.name ?? String(court.id)) : nextNumber));
  const [touched, setTouched] = useState(false);
  const check = validCourtName(courts, name, court?.id ?? null);

  function handleSubmit(e) {
    e?.preventDefault();
    setTouched(true);
    if (!check.error) onSave(check.name);
  }

  return (
    <ConfirmDialog
      title={court ? `Rename ${courtLabel(court)}` : 'Add a court'}
      confirmLabel={court ? 'Save' : 'Add court'}
      focusConfirm={false}
      onConfirm={handleSubmit}
      onCancel={onCancel}
    >
      <form className="event-form" onSubmit={handleSubmit}>
        <label>
          Court number or name
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={MAX_COURT_NAME}
            autoComplete="off"
            autoFocus
            onFocus={(e) => e.target.select()}
          />
        </label>
        <p className="form-hint">
          {check.error && touched ? (
            <span className="hint">{check.error}</span>
          ) : (
            <>
              Shows as <strong>{check.name ? courtLabel({ name: check.name }) : '…'}</strong>. Use
              the venue&apos;s number, like 7, or a name like Center Court.
            </>
          )}
        </p>
        <button type="submit" hidden />
      </form>
    </ConfirmDialog>
  );
}
