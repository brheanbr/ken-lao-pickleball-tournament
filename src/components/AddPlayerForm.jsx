import { useState } from 'react';
import { SKILL_LEVELS } from '../constants/skillLevels';
import { GENDERS, MAX_NICKNAME } from '../constants/members';
import { matchPeople } from '../utils/nicknames';
import Choice from './Choice';
import MemberBadge from './MemberBadge';
import SkillBadge from './SkillBadge';

// New people on the list start at Intermediate, as when registering.
const DEFAULT_SKILL = 'Intermediate';

/**
 * Adds a player to the event. `full` (e.g. "Event is full (24/24).")
 * disables adding while at capacity.
 *
 * With the members and guests list (`members`), it works like registration:
 * people on the list who match what's typed are offered, and adding one
 * brings in that person; a nickname that isn't on the list also needs a
 * gender and skill level and joins the list as a guest. Calls
 * `onAdd(nickname, details)`, where `details` ({ gender, skill }) is only
 * given for someone new. `taken` holds nicknames already in the event.
 *
 * Without `members` it simply adds a name and skill level.
 */
export default function AddPlayerForm({ onAdd, full = null, members = null, taken = [] }) {
  const [name, setName] = useState('');
  const [gender, setGender] = useState('');
  const defaultSkill = members ? DEFAULT_SKILL : SKILL_LEVELS[0];
  const [skill, setSkill] = useState(defaultSkill);

  const trimmed = name.trim().replace(/\s+/g, ' ');
  const lower = trimmed.toLowerCase();
  const inEvent = taken.some((n) => n.toLowerCase() === lower);
  const listed = members?.find((m) => m.name.toLowerCase() === lower);
  const suggestions = members && !full ? matchPeople(members, trimmed, { exclude: taken }) : [];
  // Someone new needs a few details; without the list it's just a skill level.
  const isNew = Boolean(members) && trimmed && !listed && !inEvent;

  function reset() {
    setName('');
    setGender('');
    setSkill(defaultSkill);
  }

  function add(nickname, details) {
    onAdd(nickname, details);
    reset();
  }

  function handleSubmit(event) {
    event.preventDefault();
    if (!trimmed || full || inEvent) return;
    if (listed) add(listed.name, null);
    else if (!members) add(trimmed, { skill });
    else if (gender) add(trimmed, { gender, skill });
  }

  return (
    <form className="add-player-form" onSubmit={handleSubmit}>
      <input
        type="text"
        placeholder={members ? 'Nickname' : 'Player name'}
        aria-label="Player name"
        value={name}
        maxLength={MAX_NICKNAME}
        autoComplete="off"
        onChange={(e) => setName(e.target.value)}
        disabled={Boolean(full)}
      />
      {!members && (
        <select
          aria-label="Skill level"
          value={skill}
          onChange={(e) => setSkill(e.target.value)}
          disabled={Boolean(full)}
        >
          {SKILL_LEVELS.map((level) => (
            <option key={level} value={level}>
              {level}
            </option>
          ))}
        </select>
      )}
      <button type="submit" disabled={Boolean(full) || inEvent || (isNew && !gender)}>
        Add to Queue
      </button>

      {inEvent && <p className="hint form-note">“{trimmed}” is already in this event.</p>}

      {suggestions.length > 0 && (
        <ul className="suggestions form-note" aria-label="On the members and guests list">
          {suggestions.map((person) => (
            <li key={person.id}>
              <span className="suggestion-text">
                Add <strong>{person.name}</strong>?
                <MemberBadge type={person.type} />
                <SkillBadge skill={person.skill} />
              </span>
              <button type="button" className="small" onClick={() => add(person.name, null)}>
                Add
              </button>
            </li>
          ))}
        </ul>
      )}

      {isNew && (
        <div className="newcomer form-note">
          <p className="newcomer-title">New nickname: {trimmed}</p>
          <p className="dialog-note">They&apos;ll join the members and guests list as a guest.</p>
          <Choice label="Gender" options={GENDERS} value={gender} onChange={setGender} />
          <Choice label="Skill level" options={SKILL_LEVELS} value={skill} onChange={setSkill} />
        </div>
      )}

      {full && <p className="hint form-note">{full}</p>}
    </form>
  );
}
