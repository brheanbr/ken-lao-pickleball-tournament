import { useState } from 'react';
import { PLAYERS_PER_MATCH } from '../constants/skillLevels';

const EMPTY_SLOTS = Array(PLAYERS_PER_MATCH).fill('');

export default function MatchupEditor({ initialIds, candidates, onSave, onCancel }) {
  const [slots, setSlots] = useState(initialIds ?? EMPTY_SLOTS);

  const candidateIds = new Set(candidates.map((p) => p.id));
  const filled = slots.filter(Boolean);
  const hasDuplicates = new Set(filled).size !== filled.length;
  const canSave = slots.every((id) => candidateIds.has(id)) && !hasDuplicates;

  function setSlot(index, playerId) {
    setSlots((prev) => prev.map((id, i) => (i === index ? playerId : id)));
  }

  function handleSubmit(event) {
    event.preventDefault();
    if (canSave) onSave(slots);
  }

  const renderSlot = (index) => (
    <select
      key={index}
      aria-label={`Player ${index + 1}`}
      value={slots[index]}
      onChange={(e) => setSlot(index, e.target.value)}
    >
      <option value="">Select player…</option>
      {candidates.map((p) => (
        <option key={p.id} value={p.id}>
          {p.name} · {p.skill}
        </option>
      ))}
    </select>
  );

  return (
    <form className="matchup-editor" onSubmit={handleSubmit}>
      <span className="team-label">Team A</span>
      {renderSlot(0)}
      {renderSlot(1)}
      <div className="versus">vs</div>
      <span className="team-label">Team B</span>
      {renderSlot(2)}
      {renderSlot(3)}

      {hasDuplicates && <p className="hint">Pick four different players.</p>}

      <div className="editor-actions">
        <button type="submit" disabled={!canSave}>
          Save Matchup
        </button>
        <button type="button" className="ghost" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
