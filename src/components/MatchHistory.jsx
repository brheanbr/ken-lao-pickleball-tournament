import { formatDuration } from '../utils/time';

const formatTime = (iso) =>
  new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

export default function MatchHistory({ matches }) {
  if (matches.length === 0) {
    return <p className="empty">No matches played yet.</p>;
  }

  // Newest first.
  return (
    <ol className="match-history">
      {[...matches].reverse().map((match) => (
        <MatchRow key={match.id} match={match} />
      ))}
    </ol>
  );
}

function MatchRow({ match }) {
  const [scoreA, scoreB] = match.scores;
  const winnerIndex = scoreA > scoreB ? 0 : 1;
  const teamClass = (index) => (index === winnerIndex ? 'team winner' : 'team');

  return (
    <li>
      <div className="match-meta">
        Match {match.id} · Court {match.courtId} · {formatTime(match.finishedAt)}
        {match.durationMs != null && (
          <span className="match-duration"> · ⏱ {formatDuration(match.durationMs)}</span>
        )}
      </div>
      <div className="match-result">
        <TeamCell match={match} index={0} className={teamClass(0)} />
        <span className="final-score">
          {scoreA} – {scoreB}
        </span>
        <TeamCell match={match} index={1} className={teamClass(1)} />
      </div>
    </li>
  );
}

// Matches recorded before Team-ups existed have no teamUp flags.
function TeamCell({ match, index, className }) {
  return (
    <span className={className}>
      {match.teams[index].join(' & ')}
      {match.teamUp?.[index] && <span className="team-up-tag">🤝 Team-up</span>}
    </span>
  );
}
