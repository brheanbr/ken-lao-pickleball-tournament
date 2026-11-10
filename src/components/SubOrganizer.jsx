import { useState } from 'react';
import { MAX_SUB_PASSCODE, MIN_SUB_PASSCODE } from '../utils/eventInfo';
import ConfirmDialog from './ConfirmDialog';

/**
 * Lets the organizer or owner give one event a sub-organizer: someone who
 * signs in with Admin using this event's own passcode and can run only this
 * event, until it ends. `passcode` is the current one, if any; `taken` are
 * other events' passcodes, which can't be reused. `onSave('')` removes it.
 */
export default function SubOrganizer({ event, passcode, taken = [], onSave }) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <>
      <button
        className={passcode ? 'ghost small sub-organizer-on' : 'ghost small'}
        onClick={() => setIsOpen(true)}
      >
        Sub-organizer
        {passcode && (
          <>
            <span className="sub-organizer-dot" aria-hidden="true" />
            <span className="visually-hidden"> (passcode set)</span>
          </>
        )}
      </button>
      {isOpen && (
        <SubOrganizerDialog
          event={event}
          passcode={passcode}
          taken={taken}
          onSave={(code) => {
            onSave(code);
            setIsOpen(false);
          }}
          onClose={() => setIsOpen(false)}
        />
      )}
    </>
  );
}

function SubOrganizerDialog({ event, passcode, taken, onSave, onClose }) {
  const [value, setValue] = useState(passcode ?? '');
  const code = value.trim();
  const problem =
    code.length < MIN_SUB_PASSCODE
      ? `Use at least ${MIN_SUB_PASSCODE} characters.`
      : taken.includes(code)
        ? 'Another event already uses that passcode.'
        : null;
  const unchanged = code === (passcode ?? '');

  function handleSubmit(e) {
    e?.preventDefault();
    if (!problem && !unchanged) onSave(code);
  }

  return (
    <ConfirmDialog
      title="Sub-organizer"
      confirmLabel={passcode ? 'Change passcode' : 'Save passcode'}
      confirmDisabled={Boolean(problem) || unchanged}
      focusConfirm={false}
      onConfirm={handleSubmit}
      onCancel={onClose}
    >
      <form className="organizer-form sub-organizer-form" onSubmit={handleSubmit}>
        <p className="dialog-note">
          Give someone this passcode to run <strong>{event.name}</strong> only. They log in with
          Admin, like you, and can add players, run courts, record results and start the event.
          They can&apos;t end or reset it, edit its details, see other events or manage members.
        </p>
        <p className="dialog-note">The passcode stops working when the event ends.</p>
        <input
          type="text"
          autoComplete="off"
          spellCheck={false}
          aria-label="Sub-organizer passcode"
          placeholder="Passcode"
          maxLength={MAX_SUB_PASSCODE}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          autoFocus
        />
        {code && problem && <p className="hint">{problem}</p>}
        {passcode && (
          <p className="sub-organizer-current">
            <span>
              Current passcode: <code>{passcode}</code>
            </span>
            <button type="button" className="text-button danger" onClick={() => onSave('')}>
              Remove
            </button>
          </p>
        )}
      </form>
    </ConfirmDialog>
  );
}
