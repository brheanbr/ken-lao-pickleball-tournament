import { useState } from 'react';
import { formatDuration } from '../utils/time';
import { isValidResult } from '../utils/results';
import ConfirmDialog from './ConfirmDialog';
import { TeamNames } from './PlayerName';

const ROLE_LABELS = { owner: 'Owner', organizer: 'Organizer', 'sub-organizer': 'Sub-organizer' };

// "Organizer & Sub-organizer"; changes from before this was kept say "unknown".
const whoChanged = (roles) =>
  roles?.length ? roles.map((r) => ROLE_LABELS[r] ?? r).join(' & ') : 'unknown';

const formatTime = (iso) =>
  new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

/**
 * Finished matches. Matches store names, so `guestNames` (lower case) says
 * which of them to tag Guest. With `onEdit(matchId, scores)` (admins), each
 * match can have its result corrected. With `showChanges` (the owner), matches
 * whose players were picked by hand, or whose score was corrected, say who
 * did it.
 */
export default function MatchHistory({ matches, guestNames = new Set(), onEdit = null, showChanges = false }) {
  const [editing, setEditing] = useState(null);

  if (matches.length === 0) {
    return <p className="empty">No matches played yet.</p>;
  }

  // Newest first.
  return (
    <ol className="match-history">
      {[...matches].reverse().map((match) => (
        <MatchRow
          key={match.id}
          match={match}
          guestNames={guestNames}
          showChanges={showChanges}
          // Matches from before player ids were kept can't be corrected.
          onEdit={onEdit && match.playerIds ? () => setEditing(match) : null}
        />
      ))}
      {editing && (
        <EditResult
          match={editing}
          onSave={(scores) => {
            onEdit(editing.id, scores);
            setEditing(null);
          }}
          onCancel={() => setEditing(null)}
        />
      )}
    </ol>
  );
}

function MatchRow({ match, guestNames, onEdit, showChanges }) {
  const [scoreA, scoreB] = match.scores;
  const winnerIndex = scoreA > scoreB ? 0 : 1;
  const teamClass = (index) => (index === winnerIndex ? 'team winner' : 'team');

  return (
    <li>
      <div className="match-meta">
        {/* Matches recorded before courts had names show the court's number. */}
        Match {match.id} · {match.courtName ?? `Court ${match.courtId}`} · {formatTime(match.finishedAt)}
        {match.durationMs != null && (
          <span className="match-duration"> · ⏱ {formatDuration(match.durationMs)}</span>
        )}
        {showChanges && match.matchupChangedBy && (
          <span className="edited-tag change-tag" title="Players picked by hand instead of by matchmaking">
            Matchup changed · {whoChanged(match.matchupChangedBy)}
          </span>
        )}
        {match.originalScores && (
          <span
            className={showChanges ? 'edited-tag change-tag' : 'edited-tag'}
            title={`First recorded as ${match.originalScores.join(' – ')}`}
          >
            {showChanges ? `Score edited · ${whoChanged(match.editedBy)}` : 'Edited'}
          </span>
        )}
        {onEdit && (
          <button
            className="icon-button match-edit"
            onClick={onEdit}
            aria-label={`Edit the result of match ${match.id}`}
            title="Edit result"
          >
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4zM13.5 6.5l4 4" />
            </svg>
          </button>
        )}
      </div>
      <div className="match-result">
        <TeamCell match={match} index={0} className={teamClass(0)} guestNames={guestNames} />
        <span className="final-score">
          {scoreA} – {scoreB}
        </span>
        <TeamCell match={match} index={1} className={teamClass(1)} guestNames={guestNames} />
      </div>
    </li>
  );
}

// Matches recorded before Team-ups existed have no teamUp flags.
function TeamCell({ match, index, className, guestNames }) {
  const team = match.teams[index].map((name) => ({
    name,
    memberType: guestNames.has(name.toLowerCase()) ? 'guest' : undefined,
  }));
  return (
    <span className={className}>
      <TeamNames
        team={team}
        prefix={className.includes('winner') && <span className="winner-star">★ </span>}
      />
      {match.teamUp?.[index] && <span className="team-up-tag">🤝 Team-up</span>}
    </span>
  );
}

const toScore = (value) => (value === '' ? NaN : Number(value));

/** Corrects a recorded result; the players' records are updated to match. */
function EditResult({ match, onSave, onCancel }) {
  const [scores, setScores] = useState(match.scores.map(String));
  const [scoreA, scoreB] = scores.map(toScore);
  const changed = scoreA !== match.scores[0] || scoreB !== match.scores[1];
  const valid = isValidResult(scoreA, scoreB);

  const scoresAt = (index) => [scoreA, scoreB][index];
  const setScore = (index, value) => setScores((prev) => prev.map((s, i) => (i === index ? value : s)));

  return (
    <ConfirmDialog
      title={`Edit match ${match.id}`}
      confirmLabel="Save result"
      confirmDisabled={!valid || !changed}
      focusConfirm={false}
      onConfirm={() => onSave([scoreA, scoreB])}
      onCancel={onCancel}
    >
      <form
        className="edit-result"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid && changed) onSave([scoreA, scoreB]);
        }}
      >
        {[0, 1].map((index) => (
          <label
            key={index}
            className={valid && scoresAt(index) > scoresAt(1 - index) ? 'edit-result-row winner' : 'edit-result-row'}
          >
            <span className="team-names">{match.teams[index].join(' & ')}</span>
            <input
              type="number"
              min="0"
              inputMode="numeric"
              className="score-input"
              value={scores[index]}
              onChange={(e) => setScore(index, e.target.value)}
              aria-label={`Score for ${match.teams[index].join(' & ')}`}
              autoFocus={index === 0}
            />
          </label>
        ))}
        {!valid && scores.every((s) => s !== '') && (
          <p className="hint">Scores can&apos;t be tied.</p>
        )}
        <p className="dialog-note">
          {match.originalScores && `First recorded as ${match.originalScores.join(' – ')}. `}
          Wins, losses and points for these four players update to match, and the
          leaderboard with them.
        </p>
        <button type="submit" hidden />
      </form>
    </ConfirmDialog>
  );
}
