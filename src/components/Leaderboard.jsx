import { gamesPlayed } from '../utils/matchmaking';
import { pointDiff, rankPlayers, winRate } from '../utils/leaderboard';
import SkillBadge from './SkillBadge';
import MemberBadge from './MemberBadge';
import { isGuest } from './PlayerName';

const PODIUM = [
  { medal: 'gold', label: '1st place' },
  { medal: 'silver', label: '2nd place' },
  { medal: 'bronze', label: '3rd place' },
];

/** Players who aren't in the rotation are marked: on hold, or out for good. */
function StatusBadge({ player, heldIds }) {
  if (player.removed) return <span className="status-badge status-out">Out</span>;
  if (heldIds.includes(player.id)) return <span className="status-badge status-hold">On Hold</span>;
  return null;
}

export default function Leaderboard({ players, heldIds = [] }) {
  if (players.length === 0) {
    return <p className="empty">Add players to see the rankings.</p>;
  }

  return (
    <div className="table-wrap">
      <table className="leaderboard">
        <thead>
          <tr>
            <th>#</th>
            <th>Player</th>
            <th className="hide-narrow">Level</th>
            <th className="num hide-tiny">GP</th>
            <th className="num">W</th>
            <th className="num">L</th>
            <th className="num">Win %</th>
            <th className="num">Pts +/-</th>
          </tr>
        </thead>
        <tbody>
          {rankPlayers(players).map((player, index) => {
            const isMarked = player.removed || heldIds.includes(player.id);
            return (
              <tr key={player.id} className={PODIUM[index] && `row-${PODIUM[index].medal}`}>
                <td>
                  <Rank index={index} />
                </td>
                <td className="player-name" title={player.name}>
                  {/* On phones the Level column is hidden and the level sits under the name. */}
                  <span className="name-cell">
                    <span className="name-line">
                      <span className="name-text">{player.name}</span>
                      {isGuest(player) && <MemberBadge type="guest" />}
                      <StatusBadge player={player} heldIds={heldIds} />
                    </span>
                    {/* On phones the badge takes the level word's place, so the
                        name keeps its width; the bars still show the level. */}
                    <span className="show-narrow narrow-meta">
                      <SkillBadge skill={player.skill} showLabel={!isMarked} />
                      <StatusBadge player={player} heldIds={heldIds} />
                    </span>
                  </span>
                </td>
                <td className="hide-narrow">
                  <SkillBadge skill={player.skill} />
                </td>
                <td className="num hide-tiny">{gamesPlayed(player)}</td>
                <td className="num wins">{player.wins}</td>
                <td className="num losses">{player.losses}</td>
                <td className="num">{Math.round(winRate(player) * 100)}%</td>
                <td className="num">
                  <PointDiff value={pointDiff(player)} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Rank({ index }) {
  const podium = PODIUM[index];
  if (!podium) return <span className="rank">{index + 1}</span>;

  return (
    <span className={`rank trophy trophy-${podium.medal}`} role="img" aria-label={podium.label}>
      <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true">
        <path d="M7 3h10v2h3a1 1 0 0 1 1 1v2a5 5 0 0 1-4.1 4.92A5 5 0 0 1 13 15.9V18h3a1 1 0 0 1 1 1v2H7v-2a1 1 0 0 1 1-1h3v-2.1a5 5 0 0 1-3.9-2.98A5 5 0 0 1 3 8V6a1 1 0 0 1 1-1h3V3Zm0 4H5v1a3 3 0 0 0 2 2.83V7Zm10 0v3.83A3 3 0 0 0 19 8V7h-2Z" />
      </svg>
    </span>
  );
}

function PointDiff({ value }) {
  if (value > 0) return <span className="positive">+{value}</span>;
  if (value < 0) return <span className="negative">{value}</span>;
  return <span>0</span>;
}
