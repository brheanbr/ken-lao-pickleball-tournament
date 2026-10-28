import { useEffect, useState } from 'react';
import { isPending } from '../state/tournamentReducer';
import { splitIntoTeams } from '../utils/matchmaking';
import { isValidResult } from '../utils/results';
import { formatDuration } from '../utils/time';
import ConfirmDialog from './ConfirmDialog';
import MatchupEditor from './MatchupEditor';
import SkillBadge from './SkillBadge';

const EMPTY_SCORES = ['', ''];

const toScore = (value) => (value === '' ? NaN : Number(value));

const teamNames = (team) => team.map((p) => p.name).join(' & ');

const NO_PARTNERS = new Map();

// True when this side is a Team-up pair: partners locked together.
const isLockedPair = (team, partners) => partners.get(team[0].id) === team[1].id;

export default function Court({
  court,
  players,
  queuedPlayers,
  partners = NO_PARTNERS,
  waitingForStart = false,
  canEdit,
  onStart,
  onFinish,
  onChangeMatchup,
  onRemove,
}) {
  const [isEditing, setIsEditing] = useState(false);

  function handleSaveMatchup(playerIds) {
    onChangeMatchup(playerIds);
    setIsEditing(false);
  }

  if (isEditing && canEdit) {
    return (
      <div className="court court-editing">
        <CourtHeader courtId={court.id} label="Edit matchup" />
        <MatchupEditor
          initialIds={court.playerIds}
          candidates={[...players, ...queuedPlayers]}
          partners={partners}
          onSave={handleSaveMatchup}
          onCancel={() => setIsEditing(false)}
        />
      </div>
    );
  }

  if (!players) {
    return (
      <div className="court">
        <CourtHeader courtId={court.id} label="Open" />
        <p className="empty">
          {waitingForStart ? 'Waiting for matches to start.' : 'Waiting for 4 players.'}
        </p>
        {canEdit && (
          <div className="court-actions">
            <button className="text-button danger" onClick={onRemove}>
              Remove court
            </button>
          </div>
        )}
      </div>
    );
  }

  if (isPending(court)) {
    return (
      <div className="court court-pending">
        <CourtHeader courtId={court.id} label="Next up" players={players} />
        <MatchedBy rule={court.matchedBy} />
        <Matchup players={players} partners={partners} />
        {canEdit && (
          <>
            <button onClick={onStart}>Start Match</button>
            <div className="court-actions">
              <button className="text-button" onClick={() => setIsEditing(true)}>
                Change matchup
              </button>
              <button className="text-button danger" onClick={onRemove}>
                Remove court
              </button>
            </div>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="court court-active">
      <CourtHeader
        courtId={court.id}
        label="In play"
        players={players}
        startedAt={court.startedAt}
      />
      <MatchedBy rule={court.matchedBy} />
      {canEdit ? (
        <>
          <ScoreForm players={players} partners={partners} onSubmit={onFinish} />
          <div className="court-actions">
            <button className="text-button" onClick={() => setIsEditing(true)}>
              Change matchup
            </button>
          </div>
        </>
      ) : (
        <Matchup players={players} partners={partners} />
      )}
    </div>
  );
}

// The usual games-played rule needs no label; the others say why these
// players were put together.
const MATCHED_BY_LABELS = {
  record: 'Matched by win record',
  fresh: 'Fresh opponents',
  organizer: "Organizer's pick",
};

function MatchedBy({ rule }) {
  const label = MATCHED_BY_LABELS[rule];
  return label ? <span className={`matched-by matched-by-${rule}`}>{label}</span> : null;
}

function Matchup({ players, partners }) {
  const [teamA, teamB] = splitIntoTeams(players);
  return (
    <div className="next-up">
      <span className="team-names">
        {teamNames(teamA)}
        <TeamUpTag team={teamA} partners={partners} />
      </span>
      <div className="versus">vs</div>
      <span className="team-names">
        {teamNames(teamB)}
        <TeamUpTag team={teamB} partners={partners} />
      </span>
    </div>
  );
}

/** Marks a side that is a Team-up pair, playing together all session. */
function TeamUpTag({ team, partners }) {
  if (!isLockedPair(team, partners)) return null;
  return (
    <span className="team-up-tag" title="These partners are teamed up for the session">
      🤝 Team-up
    </span>
  );
}

function CourtHeader({ courtId, label, players, startedAt }) {
  const skills = new Set(players?.map((p) => p.skill));

  return (
    <div className="court-header">
      <div className="court-title">
        <h3>Court {courtId}</h3>
        <span className="status">{label}</span>
        {startedAt && <MatchTimer startedAt={startedAt} />}
      </div>
      {skills.size === 1 && <SkillBadge skill={players[0].skill} />}
      {skills.size > 1 && <span className="status">Mixed levels</span>}
    </div>
  );
}

// Counts up from the stored start time, so it stays correct after a refresh.
function MatchTimer({ startedAt }) {
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, []);

  return (
    <span className="match-timer" aria-label="Time in play">
      ⏱ {formatDuration(now - Date.parse(startedAt))}
    </span>
  );
}

function ScoreForm({ players, partners, onSubmit }) {
  const [scores, setScores] = useState(EMPTY_SCORES);
  const [teamA, teamB] = splitIntoTeams(players);
  const [scoreA, scoreB] = scores.map(toScore);
  const canSubmit = isValidResult(scoreA, scoreB);
  const [isConfirming, setIsConfirming] = useState(false);

  function setScore(teamIndex, value) {
    setScores((prev) => prev.map((s, i) => (i === teamIndex ? value : s)));
  }

  // Results can't be undone, so the organizer checks them before saving.
  function handleSubmit(event) {
    event.preventDefault();
    if (canSubmit) setIsConfirming(true);
  }

  function handleConfirm() {
    setIsConfirming(false);
    onSubmit([scoreA, scoreB]);
    setScores(EMPTY_SCORES);
  }

  return (
    <form onSubmit={handleSubmit}>
      <TeamRow team={teamA} partners={partners} score={scores[0]} onChange={(v) => setScore(0, v)} />
      <div className="versus">vs</div>
      <TeamRow team={teamB} partners={partners} score={scores[1]} onChange={(v) => setScore(1, v)} />
      <button type="submit" className="record-button" disabled={!canSubmit}>
        Record Result
      </button>

      {isConfirming && (
        <ConfirmDialog
          title="Record this result?"
          onConfirm={handleConfirm}
          onCancel={() => setIsConfirming(false)}
        >
          <div className="confirm-result">
            <ResultLine team={teamA} score={scoreA} won={scoreA > scoreB} />
            <ResultLine team={teamB} score={scoreB} won={scoreB > scoreA} />
          </div>
          <p className="dialog-note">Results can&apos;t be changed once recorded.</p>
        </ConfirmDialog>
      )}
    </form>
  );
}

function ResultLine({ team, score, won }) {
  return (
    <div className={won ? 'result-line winner' : 'result-line'}>
      <span className="team-names">{teamNames(team)}</span>
      <span className="result-score">{score}</span>
    </div>
  );
}

function TeamRow({ team, partners, score, onChange }) {
  const names = teamNames(team);

  return (
    <div className="team-row">
      <span className="team-names">
        {names}
        <TeamUpTag team={team} partners={partners} />
      </span>
      <input
        type="number"
        min="0"
        inputMode="numeric"
        className="score-input"
        aria-label={`Score for ${names}`}
        placeholder="0"
        value={score}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}
