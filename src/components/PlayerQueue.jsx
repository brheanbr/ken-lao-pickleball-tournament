import { gamesPlayed } from '../utils/matchmaking';
import SkillBadge from './SkillBadge';

export default function PlayerQueue({ players, onRemove }) {
  if (players.length === 0) {
    return <p className="empty">No players waiting.</p>;
  }

  return (
    <ol className="player-queue">
      {players.map((player, index) => (
        <li key={player.id}>
          <span className="position">{index + 1}</span>
          <span className="queue-info">
            <span className="player-name">{player.name}</span>
            <span className="queue-meta">
              <SkillBadge skill={player.skill} />
              <span className="games">{gamesPlayed(player)} GP</span>
            </span>
          </span>
          {onRemove && (
            <button
              className="text-button danger"
              onClick={() => onRemove(player.id)}
              aria-label={`Remove ${player.name}`}
            >
              Remove
            </button>
          )}
        </li>
      ))}
    </ol>
  );
}
