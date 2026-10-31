import { useEffect, useState } from 'react';
import { SKILL_LEVELS } from '../constants/skillLevels';
import { GENDERS, MAX_NICKNAME } from '../constants/members';
import { gamesPlayed } from '../utils/matchmaking';
import { MIN_LOOKUP } from '../utils/nicknames';
import Choice from './Choice';
import MemberBadge from './MemberBadge';
import ConfirmDialog from './ConfirmDialog';

const DEFAULT_SKILL = 'Intermediate';
// How long typing pauses before asking the server who matches.
const LOOKUP_DELAY_MS = 250;

/**
 * Lets visitors sign up for the live event while there are open slots, and
 * shows who's registered.
 *
 * Visitors enter their nickname. As they type, people on the members and
 * guests list who match are offered ("Are you …?"); confirming registers them
 * as that person. A nickname that isn't on the list is asked for a gender and
 * skill level (`newcomerNickname`), then registers and joins the list as a
 * guest. `nicknameMatches` are the server's suggestions for `onLookup`.
 *
 * Visitors can only delete their own registration (made from this device), as
 * long as they haven't played yet and aren't on court; the server enforces the
 * same rule. Admins can delete anyone, even on court; for them this is just
 * the list of registrations (they add people with Add Player instead).
 * `onCourtIds` maps players on court to their court's name ("Court 2").
 */
export default function RegistrationModal({
  event,
  players,
  onCourtIds,
  myRegistration,
  isOrganizer,
  notice,
  newcomerNickname = null,
  nicknameMatches = null,
  onLookup = () => {},
  onRegister,
  onUnregister,
  onClose,
}) {
  const [nickname, setNickname] = useState('');
  const [gender, setGender] = useState('');
  const [skill, setSkill] = useState(DEFAULT_SKILL);
  const [confirmingId, setConfirmingId] = useState(null);
  const slotsLeft = Math.max(0, event.capacity - players.length);
  const full = slotsLeft === 0;
  const trimmed = nickname.trim().replace(/\s+/g, ' ');
  const taken = players.some((p) => p.name.toLowerCase() === trimmed.toLowerCase());
  // Asking for details only while the nickname is still the new one.
  const isNewcomer =
    Boolean(newcomerNickname) && newcomerNickname.toLowerCase() === trimmed.toLowerCase();
  const canRegister = !full && trimmed && !taken && (!isNewcomer || gender);
  // Suggestions for exactly what's typed now, leaving out who's already in.
  const registered = new Set(players.map((p) => p.name.toLowerCase()));
  const suggestions =
    !full && !isNewcomer && nicknameMatches?.query.toLowerCase() === trimmed.toLowerCase()
      ? nicknameMatches.matches.filter((m) => !registered.has(m.name.toLowerCase()))
      : [];

  useEffect(() => {
    if (full || trimmed.length < MIN_LOOKUP) return undefined;
    const timer = setTimeout(() => onLookup(trimmed), LOOKUP_DELAY_MS);
    return () => clearTimeout(timer);
  }, [trimmed, full]); // eslint-disable-line react-hooks/exhaustive-deps

  // Clear the form once this device's registration comes through.
  useEffect(() => {
    setNickname('');
    setGender('');
    setSkill(DEFAULT_SKILL);
  }, [myRegistration?.playerId]);

  const canDelete = (player) =>
    isOrganizer ||
    (!onCourtIds.has(player.id) &&
      myRegistration?.playerId === player.id &&
      player.registered &&
      gamesPlayed(player) === 0);
  const courtOf = (player) => onCourtIds.get?.(player.id);

  function handleSubmit(e) {
    e?.preventDefault();
    if (!canRegister) return;
    if (isNewcomer) onRegister(trimmed, { gender, skill });
    else onRegister(trimmed);
  }

  const slots = (
    <p className={full ? 'slots slots-full' : 'slots'}>
      {full ? (
        <strong>Event is full ({players.length}/{event.capacity}).</strong>
      ) : (
        <>
          <strong>{slotsLeft}</strong> {slotsLeft === 1 ? 'slot' : 'slots'} left of {event.capacity}
        </>
      )}
    </p>
  );

  return (
    <ConfirmDialog
      title={isOrganizer ? `Registrations for ${event.name}` : `Register for ${event.name}`}
      confirmLabel={isOrganizer ? 'Done' : isNewcomer ? 'Register as guest' : 'Register'}
      cancelLabel={isOrganizer ? null : 'Close'}
      confirmDisabled={!isOrganizer && !canRegister}
      focusConfirm={isOrganizer}
      onConfirm={isOrganizer ? onClose : handleSubmit}
      onCancel={onClose}
    >
      {isOrganizer ? (
        <div className="event-form">
          {slots}
          <p className="dialog-note">
            Tap ✕ to delete someone who backed out; their spot opens up again. Deleting someone
            on a court calls off that court&apos;s match. To add someone, use Add Player.
          </p>
          {notice && <p className="hint">{notice}</p>}
        </div>
      ) : (
        <form className="event-form" onSubmit={handleSubmit}>
          {slots}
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
              placeholder={full ? 'No slots left' : 'Your nickname'}
              autoComplete="nickname"
              autoFocus
            />
          </label>
          {suggestions.length > 0 && (
            <ul className="suggestions" aria-label="Are you one of these?">
              {suggestions.map((match) => (
                <li key={match.name}>
                  <span className="suggestion-text">
                    Are you <strong>{match.name}</strong>?
                    <MemberBadge type={match.type} />
                  </span>
                  <button type="button" className="small" onClick={() => onRegister(match.name)}>
                    Yes, that&apos;s me
                  </button>
                </li>
              ))}
            </ul>
          )}
          {isNewcomer ? (
            <div className="newcomer">
              <p className="newcomer-title">Welcome, {trimmed}!</p>
              <p className="dialog-note">
                You&apos;re new here. Tell us a little about you and you&apos;ll join as a guest.
              </p>
              <Choice label="Gender" options={GENDERS} value={gender} onChange={setGender} />
              <Choice label="Skill level" options={SKILL_LEVELS} value={skill} onChange={setSkill} />
            </div>
          ) : (
            !full && (
              <p className="form-hint">
                Members and guests: use the nickname you&apos;re listed under.
              </p>
            )
          )}
          {taken && <p className="hint">“{trimmed}” is already registered. Try another nickname.</p>}
          {notice && <p className="hint">{notice}</p>}
        </form>
      )}

      {players.length > 0 && (
        <div className="registrations">
          <h3>Registered ({players.length})</h3>
          <ul>
            {players.map((player) =>
              confirmingId === player.id ? (
                <li key={player.id} className="confirming">
                  <span>
                    Delete {player.name}?
                    {courtOf(player) !== undefined && (
                      <span className="confirm-warning">
                        They&apos;re on {courtOf(player)}: that match is called off and the
                        other players go back to the front of Up Next.
                      </span>
                    )}
                  </span>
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
                  <span className="registration-name">
                    {player.name}
                    <MemberBadge type={player.memberType} />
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
