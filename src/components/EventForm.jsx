import { useState } from 'react';
import { localDateTime } from '../utils/eventDate';
import {
  DEFAULT_COURTS,
  MAX_COURTS,
  MAX_DESCRIPTION,
  MAX_PAYMENT_INFO,
  MIN_COURTS,
  parseCourts,
  parseFee,
} from '../utils/eventInfo';
import ConfirmDialog from './ConfirmDialog';

// Mirrors the server's checks (worker/events.js) so mistakes show up before
// anything is sent.
export const MIN_CAPACITY = 4;
export const MAX_CAPACITY = 500;

export function detailsError({ name, startsAt, capacity, fee = '', courts = '' }) {
  if (!name.trim()) return 'Give the event a name.';
  if (!startsAt) return 'Pick a date and time.';
  const n = Number(capacity);
  if (!Number.isInteger(n) || n < MIN_CAPACITY || n > MAX_CAPACITY) {
    return `Capacity must be a whole number from ${MIN_CAPACITY} to ${MAX_CAPACITY}.`;
  }
  if (Number.isNaN(parseCourts(courts))) {
    return `Courts must be a whole number from ${MIN_COURTS} to ${MAX_COURTS}.`;
  }
  if (Number.isNaN(parseFee(fee))) return 'Enter the fee in pesos, like 200 or 150.50.';
  return null;
}

/** Creates an event, or edits one when `event` is given. */
export default function EventForm({ event, onSave, onCancel }) {
  const [details, setDetails] = useState(() => ({
    name: event?.name ?? '',
    location: event?.location ?? '',
    startsAt: event?.startsAt ?? localDateTime(),
    capacity: String(event?.capacity ?? 24),
    description: event?.description ?? '',
    // Blank is free.
    fee: event?.fee ? String(event.fee) : '',
    paymentInfo: event?.paymentInfo ?? '',
    // Only when creating: afterwards courts are added and removed on the Courts panel.
    courts: event ? '' : String(DEFAULT_COURTS),
  }));
  const [touched, setTouched] = useState(false);
  const problem = detailsError(details);

  const set = (field) => (e) => setDetails((prev) => ({ ...prev, [field]: e.target.value }));

  function handleSubmit(e) {
    e?.preventDefault();
    setTouched(true);
    if (!problem) {
      const { courts, ...rest } = details;
      onSave({
        ...rest,
        capacity: Number(details.capacity),
        fee: parseFee(details.fee),
        ...(event ? {} : { courts: parseCourts(courts) }),
      });
    }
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
            The event starts as a draft that only admins can see. Open registration to let
            people see the details and sign up, or press Start event when you&apos;re ready to
            play.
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
        {!event && (
          <label>
            Number of courts
            <input
              type="number"
              inputMode="numeric"
              min={MIN_COURTS}
              max={MAX_COURTS}
              value={details.courts}
              onChange={set('courts')}
              aria-label="Number of courts"
              aria-describedby="courts-note"
            />
            <span id="courts-note" className="field-note">
              You can add or remove courts later from the Courts panel.
            </span>
          </label>
        )}
        <label>
          <span className="label-row">
            Description
            <span className="char-count">
              {details.description.length}/{MAX_DESCRIPTION}
            </span>
          </span>
          <textarea
            value={details.description}
            onChange={set('description')}
            maxLength={MAX_DESCRIPTION}
            rows={5}
            placeholder="Optional: what to expect, what to bring, parking…"
          />
        </label>
        <label>
          Fee (₱)
          <span className="peso-input">
            <span aria-hidden="true">₱</span>
            <input
              inputMode="decimal"
              value={details.fee}
              onChange={set('fee')}
              placeholder="Free"
              aria-label="Fee in pesos"
              aria-describedby="fee-note"
            />
          </span>
          <span id="fee-note" className="field-note">Leave blank if it&apos;s free.</span>
        </label>
        <label>
          How to pay
          <input
            value={details.paymentInfo}
            onChange={set('paymentInfo')}
            maxLength={MAX_PAYMENT_INFO}
            placeholder="Optional, e.g. GCash 0917 123 4567 (Brae)"
          />
        </label>
        {touched && problem && <p className="hint">{problem}</p>}
        {/* Lets Enter submit from any field. */}
        <button type="submit" hidden />
      </form>
    </ConfirmDialog>
  );
}
