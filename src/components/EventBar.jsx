import { useState } from 'react';
import { formatEventDate, isInFuture } from '../utils/eventDate';
import ConfirmDialog from './ConfirmDialog';
import EventForm from './EventForm';

const STATUS_LABELS = { draft: 'Draft', open: 'Open for registration', live: 'Live', ended: 'Ended' };

// Visitors can sign up while an event is open for registration or live.
const TAKES_REGISTRATIONS = ['open', 'live'];

/**
 * The open event's details. Admins also edit it, open or close registration,
 * and start, end and reopen it here; visitors can open registration.
 */
export default function EventBar({
  events,
  currentEvent,
  playerCount,
  inPlayCount = 0,
  isOrganizer,
  onUpdate,
  onOpenRegistration,
  onCloseRegistration,
  onStart,
  onEnd,
  onReopen,
  onRegister,
  onManageRegistrations,
}) {
  const [dialog, setDialog] = useState(null); // edit | openReg | closeReg | start | end | reopen
  const close = () => setDialog(null);
  const isFull = currentEvent && playerCount >= currentEvent.capacity;
  const liveEvent = events.find((e) => e.status === 'live');
  const otherLive = liveEvent && liveEvent.id !== currentEvent?.id ? liveEvent : null;

  return (
    <section className="event-bar" aria-label="Event">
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
            {onRegister && TAKES_REGISTRATIONS.includes(currentEvent.status) && (
              <button className={isFull ? 'ghost small' : 'small'} onClick={onRegister}>
                {isFull ? 'Registrations' : 'Register'}
              </button>
            )}
            {isOrganizer && (
              <>
                <button className="ghost small" onClick={() => setDialog('edit')}>
                  Edit details
                </button>
                {onManageRegistrations && currentEvent.status !== 'ended' && (
                  <button className="ghost small" onClick={onManageRegistrations}>
                    Registrations
                  </button>
                )}
                {currentEvent.status === 'draft' && (
                  <button className="ghost small" onClick={() => setDialog('openReg')}>
                    Open registration
                  </button>
                )}
                {currentEvent.status === 'open' && (
                  <button className="ghost small" onClick={() => setDialog('closeReg')}>
                    Close registration
                  </button>
                )}
                {(currentEvent.status === 'draft' || currentEvent.status === 'open') && (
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

      {dialog === 'edit' && (
        <EventForm
          event={currentEvent}
          onSave={(details) => {
            onUpdate(currentEvent.id, details);
            close();
          }}
          onCancel={close}
        />
      )}

      {dialog === 'openReg' && (
        <ConfirmDialog
          title={`Open “${currentEvent.name}” for registration?`}
          confirmLabel="Open registration"
          onConfirm={() => {
            onOpenRegistration(currentEvent.id);
            close();
          }}
          onCancel={close}
        >
          <p className="dialog-text">
            Everyone will see it under Open for registration on the landing page and can sign
            up while there are slots. Press Start event when it&apos;s time to play.
          </p>
        </ConfirmDialog>
      )}

      {dialog === 'closeReg' && (
        <ConfirmDialog
          title={`Close registration for “${currentEvent.name}”?`}
          confirmLabel="Close registration"
          onConfirm={() => {
            onCloseRegistration(currentEvent.id);
            close();
          }}
          onCancel={close}
        >
          <p className="dialog-text">
            It goes back to a draft that only admins can see. Everyone who signed up stays
            registered.
          </p>
        </ConfirmDialog>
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
