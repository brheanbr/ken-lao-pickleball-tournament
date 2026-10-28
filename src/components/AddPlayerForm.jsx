import { useState } from 'react';
import { SKILL_LEVELS } from '../constants/skillLevels';

/** `full` (e.g. "Event is full (24/24).") disables adding while at capacity. */
export default function AddPlayerForm({ onAdd, full = null }) {
  const [name, setName] = useState('');
  const [skill, setSkill] = useState(SKILL_LEVELS[0]);

  function handleSubmit(event) {
    event.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName || full) return;

    onAdd({ id: crypto.randomUUID(), name: trimmedName, skill });
    setName('');
  }

  return (
    <form className="add-player-form" onSubmit={handleSubmit}>
      <input
        type="text"
        placeholder="Player name"
        aria-label="Player name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        disabled={Boolean(full)}
      />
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
      <button type="submit" disabled={Boolean(full)}>
        Add to Queue
      </button>
      {full && <p className="hint form-note">{full}</p>}
    </form>
  );
}
