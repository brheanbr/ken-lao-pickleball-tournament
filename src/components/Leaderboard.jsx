import { gamesPlayed } from '../utils/matchmaking';
import { pointDiff, rankPlayers, winRate } from '../utils/leaderboard';
import SkillBadge from './SkillBadge';

export default function Leaderboard({ players }) {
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
            <th>Level</th>
            <th className="num">GP</th>
            <th className="num">W</th>
            <th className="num">L</th>
            <th className="num">Win %</th>
            <th className="num">Pts +/-</th>
          </tr>
        </thead>
        <tbody>
          {rankPlayers(players).map((player, index) => (
            <tr key={player.id}>
              <td>
                <span className={`rank rank-${index + 1}`}>{index + 1}</span>
              </td>
              <td className="player-name">{player.name}</td>
              <td>
                <SkillBadge skill={player.skill} />
              </td>
              <td className="num">{gamesPlayed(player)}</td>
              <td className="num">{player.wins}</td>
              <td className="num">{player.losses}</td>
              <td className="num">{Math.round(winRate(player) * 100)}%</td>
              <td className="num">
                <PointDiff value={pointDiff(player)} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PointDiff({ value }) {
  if (value > 0) return <span className="positive">+{value}</span>;
  if (value < 0) return <span className="negative">{value}</span>;
  return <span>0</span>;
}
