import { useState } from 'react';
import { formatEventDate, isInFuture } from '../utils/eventDate';
import ConfirmDialog from './ConfirmDialog';
import EventForm from './EventForm';
import ManageMenu from './ManageMenu';
import SubOrganizerDialog from './SubOrganizer';

const STATUS_LABELS = { draft: 'Draft', open: 'Open for registration', live: 'Live', ended: 'Ended' };

// Visitors can sign up while an event is open for registration or live.
const TAKES_REGISTRATIONS = ['open', 'live'];

/**
 * The open event's details. Admins also edit it, open or close registration,
 * start it, take it back to registration, end it, and reopen an ended event
 * for corrections here; visitors can open registration.
 *
 * For admins only the next step stays in view (Start event, End event, …);
 * the player count opens Registrations, and everything else is under Manage
 * (see ManageMenu).
 *
 * Full admins also give the event a sub-organizer passcode
 * (`onSetSubPasscode`). A sub-organizer (`isSubOrganizer`) runs the event but
 * can't edit its details, end it or reopen it.
 */
export default function EventBar({
  events,
  currentEvent,
  playerCount,
  inPlayCount = 0,
  isOrganizer,
  isSubOrganizer = false,
  subPasscode = null,
  takenPasscodes = [],
  onSetSubPasscode = null,
  onUpdate,
  onOpenRegistration,
  onCloseRegistration,
  onStart,
  onEnd,
  onReopen,
  onFinishEditing,
  onBackToRegistration,
  onRegister,
  onManageRegistrations,
}) {
  // edit | sub | openReg | closeReg | start | back | end | reopen
  const [dialog, setDialog] = useState(null);
  const close = () => setDialog(null);
  const isFull = currentEvent && playerCount >= currentEvent.capacity;
  const liveEvent = events.find((e) => e.status === 'live');
  const otherLive = liveEvent && liveEvent.id !== currentEvent?.id ? liveEvent : null;
  const status = currentEvent?.status;

  // Under Manage: changes that aren't the next step.
  const manageItems = [
    !isSubOrganizer && {
      id: 'edit',
      label: 'Edit details',
      note: 'Name, date, capacity, fee and ranking',
      onSelect: () => setDialog('edit'),
    },
    onSetSubPasscode &&
      status !== 'ended' && {
        id: 'sub',
        label: 'Sub-organizer',
        note: subPasscode ? 'On: change or remove the passcode' : 'Off: let someone run this event',
        onSelect: () => setDialog('sub'),
      },
    status === 'open' && {
      id: 'closeReg',
      label: 'Close registration',
      note: 'Back to a draft only admins can see',
      onSelect: () => setDialog('closeReg'),
    },
    status === 'live' && {
      id: 'back',
      label: 'Back to registration',
      note: 'Pause play; results so far are kept',
      onSelect: () => setDialog('back'),
    },
  ].filter(Boolean);

  return (
    <section className="event-bar" aria-label="Event">
      {currentEvent && (
        <div className="event-details">
          <span className={`event-status event-status-${currentEvent.status}`}>
            {STATUS_LABELS[currentEvent.status]}
          </span>
          {currentEvent.editing && <span className="event-status event-status-editing">Editing</span>}
          {currentEvent.location && <span>📍 {currentEvent.location}</span>}
          <span>📅 {formatEventDate(currentEvent.startsAt)}</span>
          {onManageRegistrations && currentEvent.status !== 'ended' ? (
            <button className="event-count" onClick={onManageRegistrations} aria-label={`Registrations: ${playerCount} of ${currentEvent.capacity}`}>
              👥 {playerCount}/{currentEvent.capacity}
              <span className="event-count-label">Registrations</span>
              <span aria-hidden="true">›</span>
            </button>
          ) : (
            <span>
              👥 {playerCount}/{currentEvent.capacity}
            </span>
          )}
          {onSetSubPasscode && subPasscode && currentEvent.status !== 'ended' && (
            <span className="event-chip">🔑 Sub-organizer on</span>
          )}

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
                <ManageMenu items={manageItems} />
                {currentEvent.status === 'draft' && (
                  <button className="ghost small" onClick={() => setDialog('openReg')}>
                    Open registration
                  </button>
                )}
                {(currentEvent.status === 'draft' || currentEvent.status === 'open') && (
                  <button className="small" onClick={() => setDialog('start')}>
                    Start event
                  </button>
                )}
                {currentEvent.status === 'live' && !isSubOrganizer && (
                  <button className="small end-button" onClick={() => setDialog('end')}>
                    End event
                  </button>
                )}
                {currentEvent.status === 'ended' && !currentEvent.editing && !isSubOrganizer && (
                  <button className="small" onClick={() => setDialog('reopen')}>
                    Reopen for edits
                  </button>
                )}
                {currentEvent.status === 'ended' && currentEvent.editing && (
                  <button className="small" onClick={() => onFinishEditing(currentEvent.id)}>
                    Done editing
                  </button>
                )}
              </>
            )}
          </span>
        </div>
      )}

      {dialog === 'sub' && (
        <SubOrganizerDialog
          event={currentEvent}
          passcode={subPasscode}
          taken={takenPasscodes}
          onSave={(code) => {
            onSetSubPasscode(currentEvent.id, code);
            close();
          }}
          onClose={close}
        />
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

      {dialog === 'reopen' && (
        <ConfirmDialog
          title={`Reopen “${currentEvent.name}” for edits?`}
          confirmLabel="Reopen for edits"
          onConfirm={() => {
            onReopen(currentEvent.id);
            close();
          }}
          onCancel={close}
        >
          <p className="dialog-text">
            You can correct match results and players&apos; levels, and delete registrations. It
            stays under Past events and won&apos;t go live; the top 3 updates as you go. Press
            Done editing when you&apos;re finished.
          </p>
        </ConfirmDialog>
      )}

      {dialog === 'back' && (
        <ConfirmDialog
          title={`Take “${currentEvent.name}” back to registration?`}
          confirmLabel="Back to registration"
          onConfirm={() => {
            onBackToRegistration(currentEvent.id);
            close();
          }}
          onCancel={close}
        >
          <p className="dialog-text">
            It goes back to Open for registration, so people can keep signing up. Courts wait
            until you press Start matches again. Results recorded so far are kept.
          </p>
          {inPlayCount > 0 && (
            <p className="dialog-note">
              {inPlayCount === 1 ? '1 match is' : `${inPlayCount} matches are`} in play and will
              be called off without a result; those players go back to the front of Up Next.
            </p>
          )}
        </ConfirmDialog>
      )}

      {dialog === 'start' && (
        <ConfirmDialog
          title={`Start “${currentEvent.name}”?`}
          confirmLabel={otherLive ? `End “${otherLive.name}” and start` : 'Start event'}
          onConfirm={() => {
            if (otherLive) onEnd(otherLive.id);
            onStart(currentEvent.id);
            close();
          }}
          onCancel={close}
        >
          <p className="dialog-text">
            Everyone will be able to watch it live and register while there are open slots.
          </p>
          {isInFuture(currentEvent.startsAt) && (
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
            and registration closes. You can reopen it later to correct results.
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
