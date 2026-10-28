import { useEffect, useState } from 'react';
import { SKILL_LEVELS } from '../constants/skillLevels';
import { gamesPlayed } from '../utils/matchmaking';
import ConfirmDialog from './ConfirmDialog';

const MAX_NICKNAME = 24;
const DEFAULT_SKILL = 'Intermediate';

/**
 * Lets visitors sign up for the live event with just a nickname while there
 * are open slots, and shows who's registered.
 *
 * Anyone can delete a registration that was made here (not one an admin
 * added), as long as that player hasn't played yet and isn't on court; the
 * server enforces the same rule. Admins can delete anyone not on court.
 */
export default function RegistrationModal({
  event,
  players,
  onCourtIds,
  myRegistration,
  isOrganizer,
  notice,
  onRegister,
  onUnregister,
  onClose,
}) {
  const [nickname, setNickname] = useState('');
  const [skill, setSkill] = useState(DEFAULT_SKILL);
  const [confirmingId, setConfirmingId] = useState(null);
  const slotsLeft = Math.max(0, event.capacity - players.length);
  const full = slotsLeft === 0;
  const trimmed = nickname.trim();
  const taken = players.some((p) => p.name.toLowerCase() === trimmed.toLowerCase());
  const canRegister = !full && trimmed && !taken;

  // Clear the form once this device's registration comes through.
  useEffect(() => {
    setNickname('');
    setSkill(DEFAULT_SKILL);
  }, [myRegistration?.playerId]);

  const canDelete = (player) =>
    !onCourtIds.has(player.id) &&
    (isOrganizer || (player.registered && gamesPlayed(player) === 0));

  function handleSubmit(e) {
    e?.preventDefault();
    if (canRegister) onRegister(trimmed, skill);
  }

  return (
    <ConfirmDialog
      title={`Register for ${event.name}`}
      confirmLabel="Register"
      cancelLabel="Close"
      confirmDisabled={!canRegister}
      focusConfirm={false}
      onConfirm={handleSubmit}
      onCancel={onClose}
    >
      <form className="event-form" onSubmit={handleSubmit}>
        <p className={full ? 'slots slots-full' : 'slots'}>
          {full ? (
            <strong>Event is full ({players.length}/{event.capacity}).</strong>
          ) : (
            <>
              <strong>{slotsLeft}</strong> {slotsLeft === 1 ? 'slot' : 'slots'} left of{' '}
              {event.capacity}
            </>
          )}
        </p>
        {myRegistration && (
          <p className="dialog-note">
            You&apos;re registered as <strong>{myRegistration.name}</strong>.
          </p>
        )}
        <label>
          Nickname
          <input
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
            maxLength={MAX_NICKNAME}
            disabled={full}
            placeholder={full ? 'No slots left' : 'What should we call you?'}
            autoFocus
          />
        </label>
        <label>
          Skill level
          <select value={skill} onChange={(e) => setSkill(e.target.value)} disabled={full}>
            {SKILL_LEVELS.map((level) => (
              <option key={level} value={level}>
                {level}
              </option>
            ))}
          </select>
        </label>
        {taken && <p className="hint">“{trimmed}” is already registered. Try another nickname.</p>}
        {notice && <p className="hint">{notice}</p>}
      </form>

      {players.length > 0 && (
        <div className="registrations">
          <h3>Registered ({players.length})</h3>
          <ul>
            {players.map((player) =>
              confirmingId === player.id ? (
                <li key={player.id} className="confirming">
                  <span>Delete {player.name}?</span>
                  <span className="row-actions">
                    <button
                      className="text-button danger"
                      onClick={() => {
                        onUnregister(player.id);
                        setConfirmingId(null);
                      }}
                    >
                      Delete
                    </button>
                    <button className="text-button" onClick={() => setConfirmingId(null)}>
                      Keep
                    </button>
                  </span>
                </li>
              ) : (
                <li key={player.id}>
                  <span>
                    {player.name}
                    {myRegistration?.playerId === player.id && <span className="you"> (you)</span>}
                  </span>
                  {canDelete(player) && (
                    <button
                      className="text-button danger"
                      aria-label={`Delete ${player.name}'s registration`}
                      onClick={() => setConfirmingId(player.id)}
                    >
                      ✕
                    </button>
                  )}
                </li>
              )
            )}
          </ul>
        </div>
      )}
    </ConfirmDialog>
  );
}
