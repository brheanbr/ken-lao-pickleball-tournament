import { useState } from 'react';
import { localDateTime } from '../utils/eventDate';
import ConfirmDialog from './ConfirmDialog';

// Mirrors the server's checks (worker/events.js) so mistakes show up before
// anything is sent.
export const MIN_CAPACITY = 4;
export const MAX_CAPACITY = 500;

export function detailsError({ name, startsAt, capacity }) {
  if (!name.trim()) return 'Give the event a name.';
  if (!startsAt) return 'Pick a date and time.';
  const n = Number(capacity);
  if (!Number.isInteger(n) || n < MIN_CAPACITY || n > MAX_CAPACITY) {
    return `Capacity must be a whole number from ${MIN_CAPACITY} to ${MAX_CAPACITY}.`;
  }
  return null;
}

/** Creates an event, or edits one when `event` is given. */
export default function EventForm({ event, onSave, onCancel }) {
  const [details, setDetails] = useState(() => ({
    name: event?.name ?? '',
    location: event?.location ?? '',
    startsAt: event?.startsAt ?? localDateTime(),
    capacity: String(event?.capacity ?? 24),
  }));
  const [touched, setTouched] = useState(false);
  const problem = detailsError(details);

  const set = (field) => (e) => setDetails((prev) => ({ ...prev, [field]: e.target.value }));

  function handleSubmit(e) {
    e?.preventDefault();
    setTouched(true);
    if (!problem) onSave({ ...details, capacity: Number(details.capacity) });
  }

  return (
    <ConfirmDialog
      title={event ? 'Edit event details' : 'New event'}
      confirmLabel={event ? 'Save' : 'Create event'}
      focusConfirm={false}
      onConfirm={handleSubmit}
      onCancel={onCancel}
    >
      <form className="event-form" onSubmit={handleSubmit}>
        {!event && (
          <p className="dialog-note">
            The event starts as a draft that only admins can see. Press Start when you&apos;re
            ready for everyone to watch and register.
          </p>
        )}
        <label>
          Event name
          <input value={details.name} onChange={set('name')} maxLength={80} autoFocus />
        </label>
        <label>
          Location
          <input
            value={details.location}
            onChange={set('location')}
            maxLength={120}
            placeholder="Optional"
          />
        </label>
        <label>
          Date and time
          <input type="datetime-local" value={details.startsAt} onChange={set('startsAt')} />
        </label>
        <label>
          Capacity (players)
          <input
            type="number"
            inputMode="numeric"
            min={MIN_CAPACITY}
            max={MAX_CAPACITY}
            value={details.capacity}
            onChange={set('capacity')}
          />
        </label>
        {touched && problem && <p className="hint">{problem}</p>}
        {/* Lets Enter submit from any field. */}
        <button type="submit" hidden />
      </form>
    </ConfirmDialog>
  );
}
