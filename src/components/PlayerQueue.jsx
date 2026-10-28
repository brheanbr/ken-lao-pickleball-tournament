import { useState } from 'react';
import { gamesPlayed } from '../utils/matchmaking';
import ConfirmDialog from './ConfirmDialog';
import SkillBadge from './SkillBadge';

export default function PlayerQueue({ players, onHold, onRemove }) {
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
          <li key={player.id}>
            <span className="position">{index + 1}</span>
            <PlayerInfo player={player} />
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
          <p className="dialog-note">
            Just taking a break? Use <strong>Hold</strong> instead, so they can come back in.
          </p>
        </ConfirmDialog>
      )}
    </>
  );
}

/** Name on top, level and games played underneath. */
export function PlayerInfo({ player }) {
  return (
    <span className="queue-info">
      <span className="player-name">{player.name}</span>
      <span className="queue-meta">
        <SkillBadge skill={player.skill} />
        <span className="games">{gamesPlayed(player)} GP</span>
      </span>
    </span>
  );
}
