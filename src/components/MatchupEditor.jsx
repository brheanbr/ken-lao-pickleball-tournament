import { useState } from 'react';
import { PLAYERS_PER_MATCH } from '../constants/skillLevels';
import { optionLabel } from './PlayerName';

const EMPTY_SLOTS = Array(PLAYERS_PER_MATCH).fill('');

const NO_PARTNERS = new Map();

// Team-up partners must be picked together, on the same side (slots 0–1 or 2–3).
function splitsAPair(slots, partners) {
  const side = (id) => Math.floor(slots.indexOf(id) / 2);
  return slots.some((id) => {
    const partner = id && partners.get(id);
    return partner && (!slots.includes(partner) || side(partner) !== side(id));
  });
}

export default function MatchupEditor({
  initialIds,
  candidates,
  partners = NO_PARTNERS,
  onSave,
  onCancel,
}) {
  const [slots, setSlots] = useState(initialIds ?? EMPTY_SLOTS);

  const candidateIds = new Set(candidates.map((p) => p.id));
  const filled = slots.filter(Boolean);
  const hasDuplicates = new Set(filled).size !== filled.length;
  const allFilled = slots.every((id) => candidateIds.has(id));
  const splitsPair = allFilled && splitsAPair(slots, partners);
  const canSave = allFilled && !hasDuplicates && !splitsPair;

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
          {optionLabel(p)}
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
      {splitsPair && (
        <p className="hint">Teamed-up players must play together on the same side.</p>
      )}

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
