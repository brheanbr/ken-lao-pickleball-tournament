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
import { AUTO_GAP, MAX_MIN_GAMES, MIN_RANKED_GAMES, rankingOf } from '../utils/leaderboard';
import ConfirmDialog from './ConfirmDialog';

// Mirrors the server's checks (worker/events.js) so mistakes show up before
// anything is sent.
export const MIN_CAPACITY = 4;
export const MAX_CAPACITY = 500;

export function detailsError({ name, startsAt, capacity, fee = '', courts = '', ranking = 'percent', minGames = 'auto' }) {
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
  const min = Number(minGames);
  if (ranking === 'percent' && minGames !== 'auto' && (!Number.isInteger(min) || min < 1 || min > MAX_MIN_GAMES)) {
    return `Minimum games must be a whole number from 1 to ${MAX_MIN_GAMES}.`;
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
    description: event?.description ?? '',
    // Blank is free.
    fee: event?.fee ? String(event.fee) : '',
    paymentInfo: event?.paymentInfo ?? '',
    // Only when creating: afterwards courts are added and removed on the Courts panel.
    courts: event ? '' : String(DEFAULT_COURTS),
    // How players are ranked (see rankingOf); new events start on Auto.
    ...(() => {
      const { rule, minGames } = event ? rankingOf(event) : { rule: 'percent', minGames: 'auto' };
      return { ranking: rule, minGames: minGames === 'auto' ? 'auto' : String(minGames) };
    })(),
  }));
  // The number typed for Minimum games, kept while Auto is picked.
  const [typedMin, setTypedMin] = useState(
    details.minGames === 'auto' ? String(MIN_RANKED_GAMES) : details.minGames
  );
  const [touched, setTouched] = useState(false);
  const problem = detailsError(details);

  const set = (field) => (e) => setDetails((prev) => ({ ...prev, [field]: e.target.value }));
  const setField = (field, value) => setDetails((prev) => ({ ...prev, [field]: value }));

  function handleSubmit(e) {
    e?.preventDefault();
    setTouched(true);
    if (!problem) {
      const { courts, ...rest } = details;
      onSave({
        ...rest,
        capacity: Number(details.capacity),
        fee: parseFee(details.fee),
        minGames: details.minGames === 'auto' ? 'auto' : Number(details.minGames),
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
        <div className="ranking-field" role="group" aria-labelledby="ranking-label">
          <span id="ranking-label" className="field-label">
            Ranking
          </span>
          <div className="segmented" role="group" aria-label="Rank players by">
            {[
              ['percent', 'Win %'],
              ['wins', 'Most wins'],
            ].map(([rule, label]) => (
              <button
                key={rule}
                type="button"
                aria-pressed={details.ranking === rule}
                onClick={() => setField('ranking', rule)}
              >
                {label}
              </button>
            ))}
          </div>
          {details.ranking === 'wins' ? (
            <span className="field-note">Total wins first, then win %, point difference and points scored.</span>
          ) : (
            <>
              <span className="field-label">Minimum games</span>
              <div className="min-games">
                <div className="segmented" role="group" aria-label="Minimum games">
                  <button
                    type="button"
                    aria-pressed={details.minGames === 'auto'}
                    onClick={() => setField('minGames', 'auto')}
                  >
                    Auto
                  </button>
                  <button
                    type="button"
                    aria-pressed={details.minGames !== 'auto'}
                    onClick={() => setField('minGames', typedMin)}
                  >
                    Set number
                  </button>
                </div>
                {details.minGames !== 'auto' && (
                  <input
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={MAX_MIN_GAMES}
                    value={details.minGames}
                    onChange={(e) => {
                      setTypedMin(e.target.value);
                      setField('minGames', e.target.value);
                    }}
                    aria-label="Minimum games number"
                  />
                )}
              </div>
              <span className="field-note">
                {details.minGames === 'auto'
                  ? `Auto: ${AUTO_GAP} fewer than the most games anyone has played (at least ${MIN_RANKED_GAMES}). `
                  : ''}
                Players below the minimum rank after the rest; then by win %, point difference and
                points scored.
              </span>
            </>
          )}
        </div>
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
            placeholder="Optional, eg Gcash: 09xxxxxxx961"
          />
        </label>
        {touched && problem && <p className="hint">{problem}</p>}
        {/* Lets Enter submit from any field. */}
        <button type="submit" hidden />
      </form>
    </ConfirmDialog>
  );
}
