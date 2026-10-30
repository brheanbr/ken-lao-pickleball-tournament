import { useState } from 'react';
import { SKILL_LEVELS } from '../constants/skillLevels';
import { gamesPlayed } from '../utils/matchmaking';
import ConfirmDialog from './ConfirmDialog';
import SkillBadge from './SkillBadge';
import PlayerName, { isGuest } from './PlayerName';

const noPartner = () => null;

export default function PlayerQueue({
  players,
  partnerOf = noPartner,
  onHold,
  onRemove,
  onSetSkill,
}) {
  const [confirmRemove, setConfirmRemove] = useState(null);

  if (players.length === 0) {
    return <p className="empty">No players waiting.</p>;
  }

  function handleConfirmRemove() {
    onRemove(confirmRemove.id);
    setConfirmRemove(null);
  }

  return (
    <>
      <ol className="player-queue">
        {players.map((player, index) => (
          <li key={player.id} className={partnerOf(player.id) ? 'teamed' : undefined}>
            <span className="position">{index + 1}</span>
            <PlayerInfo player={player} partner={partnerOf(player.id)} onSetSkill={onSetSkill} />
            {(onHold || onRemove) && (
              <span className="queue-actions">
                {onHold && (
                  <button
                    className="text-button hold"
                    onClick={() => onHold(player.id)}
                    aria-label={`Hold ${player.name}`}
                  >
                    Hold
                  </button>
                )}
                {onRemove && (
                  <button
                    className="text-button danger"
                    onClick={() => setConfirmRemove(player)}
                    aria-label={`Remove ${player.name}`}
                  >
                    Remove
                  </button>
                )}
              </span>
            )}
          </li>
        ))}
      </ol>

      {confirmRemove && (
        <ConfirmDialog
          title={`Remove ${confirmRemove.name}?`}
          confirmLabel="Remove player"
          danger
          onConfirm={handleConfirmRemove}
          onCancel={() => setConfirmRemove(null)}
        >
          <p className="dialog-text">
            {confirmRemove.name} leaves the event for good and won't be matched again. Their
            record stays on the leaderboard, marked <strong>Out</strong>.
          </p>
          {partnerOf(confirmRemove.id) && (
            <p className="dialog-text">
              Their Team-up with {partnerOf(confirmRemove.id).name} ends;{' '}
              {partnerOf(confirmRemove.id).name} stays in Up Next.
            </p>
          )}
          <p className="dialog-note">
            Just taking a break? Use <strong>Hold</strong> instead, so they can come back in.
          </p>
        </ConfirmDialog>
      )}
    </>
  );
}

/**
 * Name on top, level and games played underneath, and who they're teamed up
 * with, if anyone. With `onSetSkill` (admins), the level opens a picker.
 */
export function PlayerInfo({ player, partner, onSetSkill }) {
  const [isEditing, setIsEditing] = useState(false);

  return (
    <span className="queue-info">
      <span className="player-name">
        <PlayerName name={player.name} guest={isGuest(player)} />
      </span>
      <span className="queue-meta">
        {onSetSkill ? (
          <button
            className="skill-button"
            onClick={() => setIsEditing(true)}
            aria-label={`Change ${player.name}'s level (${player.skill})`}
          >
            <SkillBadge skill={player.skill} />
          </button>
        ) : (
          <SkillBadge skill={player.skill} />
        )}
        <span className="games">{gamesPlayed(player)} GP</span>
      </span>
      {partner && <span className="team-chip">🤝 Team-up with {partner.name}</span>}
      {isEditing && (
        <SkillPicker
          player={player}
          onPick={(skill) => {
            if (skill !== player.skill) onSetSkill(player.id, skill);
            setIsEditing(false);
          }}
          onCancel={() => setIsEditing(false)}
        />
      )}
    </span>
  );
}

function SkillPicker({ player, onPick, onCancel }) {
  const [skill, setSkill] = useState(player.skill);
  return (
    <ConfirmDialog
      title={`${player.name}'s level`}
      confirmLabel="Save"
      onConfirm={() => onPick(skill)}
      onCancel={onCancel}
    >
      <div className="skill-options" role="radiogroup" aria-label="Level">
        {SKILL_LEVELS.map((level) => (
          <label key={level} className={level === skill ? 'skill-option selected' : 'skill-option'}>
            <input
              type="radio"
              name="skill"
              value={level}
              checked={level === skill}
              onChange={() => setSkill(level)}
            />
            <SkillBadge skill={level} />
          </label>
        ))}
      </div>
    </ConfirmDialog>
  );
}
