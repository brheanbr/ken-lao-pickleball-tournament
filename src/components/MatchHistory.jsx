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
  const [viewing, setViewing] = useState(false);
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
        {/* The owner taps a badge to see what changed (see MatchChanges). */}
        {showChanges && match.matchupChangedBy && (
          <button className="edited-tag change-tag" onClick={() => setViewing(true)}>
            Matchup changed · {whoChanged(match.matchupChangedBy)}
          </button>
        )}
        {match.originalScores && showChanges && (
          <button className="edited-tag change-tag" onClick={() => setViewing(true)}>
            Score edited · {whoChanged(match.editedBy)}
          </button>
        )}
        {match.originalScores && !showChanges && (
          <span className="edited-tag" title={`First recorded as ${match.originalScores.join(' – ')}`}>
            Edited
          </span>
        )}
        {viewing && <MatchChanges match={match} onClose={() => setViewing(false)} />}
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
const lineup = (names) => `${names[0]} & ${names[1]} vs ${names[2]} & ${names[3]}`;
const score = (scores) => scores.join(' – ');
const sameScores = (a, b) => a?.[0] === b?.[0] && a?.[1] === b?.[1];

/** Who made a change and when: "Sub-organizer · 7:42 PM". */
function ChangeHead({ change }) {
  return (
    <p className="change-head">
      <strong>{ROLE_LABELS[change.by] ?? 'Unknown'}</strong>
      {change.at && ` · ${formatTime(change.at)}`}
    </p>
  );
}

/**
 * For the owner: what changed in a match, step by step. Matchups changed by
 * hand list the players before and after; corrected scores list each edit.
 * Changes from before details were kept say what's known.
 */
function MatchChanges({ match, onClose }) {
  const matchupChanges = match.matchupChanges ?? [];
  const scoreEdits = match.scoreEdits ?? [];
  // Score corrections made before each one was recorded.
  const earlierEdits = match.originalScores && !sameScores(match.originalScores, scoreEdits[0]?.from);

  return (
    <ConfirmDialog
      title={`Changes to match ${match.id}`}
      confirmLabel="Close"
      cancelLabel={null}
      onConfirm={onClose}
      onCancel={onClose}
    >
      <div className="match-changes">
        {match.matchupChangedBy && (
          <section aria-label="Matchup changes">
            <h3>Matchup</h3>
            {matchupChanges.length === 0 && (
              <p className="dialog-note">
                Players picked by hand by {whoChanged(match.matchupChangedBy)}. Who was in the
                matchup before wasn&apos;t recorded yet.
              </p>
            )}
            {matchupChanges.map((change, i) => {
              const out = change.from.filter((name) => !change.to.includes(name));
              const added = change.to.filter((name) => !change.from.includes(name));
              return (
                <div className="change-item" key={i}>
                  <ChangeHead change={change} />
                  <p>
                    <span className="change-label">Before</span> {lineup(change.from)}
                  </p>
                  <p>
                    <span className="change-label">After</span> {lineup(change.to)}
                  </p>
                  <p className="change-diff">
                    {out.length || added.length ? (
                      <>
                        {out.length > 0 && <span className="change-out">Out: {out.join(', ')}</span>}
                        {added.length > 0 && <span className="change-in">In: {added.join(', ')}</span>}
                      </>
                    ) : (
                      'Same players, teams rearranged'
                    )}
                  </p>
                </div>
              );
            })}
          </section>
        )}

        {match.originalScores && (
          <section aria-label="Score edits">
            <h3>Score</h3>
            {earlierEdits && (
              <p className="dialog-note">
                First recorded as {score(match.originalScores)}
                {scoreEdits.length ? '' : `, now ${score(match.scores)}`}. Who corrected it
                {scoreEdits.length ? ' first' : ''}, and when, wasn&apos;t recorded yet.
              </p>
            )}
            {scoreEdits.map((edit, i) => (
              <div className="change-item" key={i}>
                <ChangeHead change={edit} />
                <p>
                  {score(edit.from)} <span aria-hidden="true">→</span>
                  <span className="visually-hidden"> changed to </span> <strong>{score(edit.to)}</strong>
                </p>
              </div>
            ))}
            <p className="change-teams">
              {match.teams[0].join(' & ')} vs {match.teams[1].join(' & ')}
            </p>
          </section>
        )}
      </div>
    </ConfirmDialog>
  );
}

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
