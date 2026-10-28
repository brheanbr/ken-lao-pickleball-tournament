import { PlayerInfo } from './PlayerQueue';

/**
 * Players taking a break. They keep their records but aren't matched until
 * they're put back in the queue.
 */
export default function OnHoldList({ players, onReturn }) {
  if (players.length === 0) {
    return <p className="empty">No players on hold.</p>;
  }

  return (
    <ul className="player-queue on-hold">
      {players.map((player) => (
        <li key={player.id}>
          <PlayerInfo player={player} />
          {onReturn && (
            <button
              className="text-button back-in"
              onClick={() => onReturn(player.id)}
              aria-label={`Put ${player.name} back in the queue`}
            >
              Back in
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}
