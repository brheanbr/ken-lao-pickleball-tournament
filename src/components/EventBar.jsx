import { useState } from 'react';
import { formatEventDate, isInFuture } from '../utils/eventDate';
import ConfirmDialog from './ConfirmDialog';
import EventForm from './EventForm';

const STATUS_LABELS = { draft: 'Draft', live: 'Live', ended: 'Ended' };

const GROUPS = [
  { status: 'live', label: 'Live now' },
  { status: 'draft', label: 'Drafts (admins only)' },
  { status: 'ended', label: 'Past events' },
];

const newestFirst = (a, b) => b.startsAt.localeCompare(a.startsAt);

/**
 * Picks which event to watch and shows its details. Admins also create,
 * edit, start, end and reopen events here; visitors can open registration.
 */
export default function EventBar({
  events,
  currentEvent,
  playerCount,
  inPlayCount = 0,
  isOrganizer,
  onSelect,
  onCreate,
  onUpdate,
  onStart,
  onEnd,
  onReopen,
  onRegister,
}) {
  const [dialog, setDialog] = useState(null); // new | edit | start | end | reopen
  const close = () => setDialog(null);
  const isFull = currentEvent && playerCount >= currentEvent.capacity;
  const liveEvent = events.find((e) => e.status === 'live');
  const otherLive = liveEvent && liveEvent.id !== currentEvent?.id ? liveEvent : null;

  return (
    <section className="event-bar" aria-label="Event">
      <div className="event-bar-row">
        <select
          className="event-select"
          aria-label="Choose an event"
          value={currentEvent?.id ?? ''}
          onChange={(e) => onSelect(e.target.value)}
        >
          {!currentEvent && <option value="">{events.length ? 'Choose an event…' : 'No events yet'}</option>}
          {GROUPS.map(({ status, label }) => {
            const group = events.filter((e) => e.status === status).sort(newestFirst);
            return group.length ? (
              <optgroup key={status} label={label}>
                {group.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name} · {formatEventDate(e.startsAt)}
                  </option>
                ))}
              </optgroup>
            ) : null;
          })}
        </select>

        {isOrganizer && (
          <button className="ghost small" onClick={() => setDialog('new')}>
            + New event
          </button>
        )}
      </div>

      {currentEvent && (
        <div className="event-details">
          <span className={`event-status event-status-${currentEvent.status}`}>
            {STATUS_LABELS[currentEvent.status]}
          </span>
          {currentEvent.location && <span>📍 {currentEvent.location}</span>}
          <span>📅 {formatEventDate(currentEvent.startsAt)}</span>
          <span>
            👥 {playerCount}/{currentEvent.capacity}
          </span>

          <span className="event-actions">
            {/* Stays available when full, so visitors can still see the list
                and delete a registration to free a slot. */}
            {onRegister && currentEvent.status === 'live' && (
              <button className={isFull ? 'ghost small' : 'small'} onClick={onRegister}>
                {isFull ? 'Registrations' : 'Register'}
              </button>
            )}
            {isOrganizer && (
              <>
                <button className="ghost small" onClick={() => setDialog('edit')}>
                  Edit details
                </button>
                {currentEvent.status === 'draft' && (
                  <button className="small" onClick={() => setDialog('start')}>
                    Start event
                  </button>
                )}
                {currentEvent.status === 'live' && (
                  <button className="small end-button" onClick={() => setDialog('end')}>
                    End event
                  </button>
                )}
                {currentEvent.status === 'ended' && (
                  <button className="ghost small" onClick={() => setDialog('reopen')}>
                    Reopen
                  </button>
                )}
              </>
            )}
          </span>
        </div>
      )}

      {(dialog === 'new' || dialog === 'edit') && (
        <EventForm
          event={dialog === 'edit' ? currentEvent : null}
          onSave={(details) => {
            if (dialog === 'new') onCreate(details);
            else onUpdate(currentEvent.id, details);
            close();
          }}
          onCancel={close}
        />
      )}

      {(dialog === 'start' || dialog === 'reopen') && (
        <ConfirmDialog
          title={dialog === 'start' ? `Start “${currentEvent.name}”?` : `Reopen “${currentEvent.name}”?`}
          confirmLabel={otherLive ? `End “${otherLive.name}” and start` : dialog === 'start' ? 'Start event' : 'Reopen'}
          onConfirm={() => {
            if (otherLive) onEnd(otherLive.id);
            (dialog === 'start' ? onStart : onReopen)(currentEvent.id);
            close();
          }}
          onCancel={close}
        >
          <p className="dialog-text">
            Everyone will be able to watch it live and register while there are open slots.
          </p>
          {dialog === 'start' && isInFuture(currentEvent.startsAt) && (
            <p className="dialog-note">
              It&apos;s scheduled for {formatEventDate(currentEvent.startsAt)}, so you&apos;re
              starting it early.
            </p>
          )}
          {otherLive && (
            <p className="dialog-note">
              Only one event can be live: “{otherLive.name}” will end and move to Past events.
            </p>
          )}
        </ConfirmDialog>
      )}

      {dialog === 'end' && (
        <ConfirmDialog
          title={`End “${currentEvent.name}”?`}
          confirmLabel="End event"
          danger
          onConfirm={() => {
            onEnd(currentEvent.id);
            close();
          }}
          onCancel={close}
        >
          <p className="dialog-text">
            It moves to Past events. Everyone can still see the results, but nothing can be changed
            and registration closes. You can reopen it if needed.
          </p>
          {inPlayCount > 0 && (
            <p className="dialog-note">
              {inPlayCount === 1 ? '1 match is' : `${inPlayCount} matches are`} still in play and
              won&apos;t be recorded.
            </p>
          )}
        </ConfirmDialog>
      )}
    </section>
  );
}
