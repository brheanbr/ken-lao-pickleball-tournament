import { useState } from 'react';
import { SKILL_LEVELS } from '../constants/skillLevels';

export default function AddPlayerForm({ onAdd }) {
  const [name, setName] = useState('');
  const [skill, setSkill] = useState(SKILL_LEVELS[0]);

  function handleSubmit(event) {
    event.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) return;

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
      />
      <select
        aria-label="Skill level"
        value={skill}
        onChange={(e) => setSkill(e.target.value)}
      >
        {SKILL_LEVELS.map((level) => (
          <option key={level} value={level}>
            {level}
          </option>
        ))}
      </select>
      <button type="submit">Add to Queue</button>
    </form>
  );
}
