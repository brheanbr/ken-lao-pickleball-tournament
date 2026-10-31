import { useEffect, useRef, useState } from 'react';
import { courtLabel, isPending } from '../state/tournamentReducer';
import { splitIntoTeams } from '../utils/matchmaking';
import { isValidResult } from '../utils/results';
import { formatDuration } from '../utils/time';
import ConfirmDialog from './ConfirmDialog';
import CourtForm from './CourtForm';
import MatchupEditor from './MatchupEditor';
import SkillBadge from './SkillBadge';
import { TeamNames } from './PlayerName';

const EMPTY_SCORES = ['', ''];

const toScore = (value) => (value === '' ? NaN : Number(value));

const teamNames = (team) => team.map((p) => p.name).join(' & ');

const NO_PARTNERS = new Map();

// The kickoff countdown after an auto-start: 3, 2, 1, then "Play!".
const COUNT_FROM = 3;
const TICK_MS = 1000;
const PLAY_MS = 900;

/**
 * Counts down when this court's next match starts by itself (auto-start), so
 * nobody misses the call. Only for starts seen live: opening the page on a
 * match already under way shows nothing. Returns the number to show, 0 for
 * "Play!", or null.
 */
function useKickoff(court) {
  const [count, setCount] = useState(null);
  const seenStart = useRef(court.startedAt);

  useEffect(() => {
    if (court.startedAt === seenStart.current) return undefined;
    seenStart.current = court.startedAt;
    if (!court.autoStarted) {
      setCount(null);
      return undefined;
    }

    setCount(COUNT_FROM);
    navigator.vibrate?.(150);
    const timers = [];
    for (let n = COUNT_FROM - 1; n >= 0; n--) {
      timers.push(setTimeout(() => setCount(n), (COUNT_FROM - n) * TICK_MS));
    }
    timers.push(setTimeout(() => setCount(null), COUNT_FROM * TICK_MS + PLAY_MS));
    return () => timers.forEach(clearTimeout);
  }, [court.startedAt, court.autoStarted]);

  return count;
}

// True when this side is a Team-up pair: partners locked together.
const isLockedPair = (team, partners) => partners.get(team[0].id) === team[1].id;

export default function Court({
  court,
  players,
  queuedPlayers,
  partners = NO_PARTNERS,
  waitingForStart = false,
  closed = false,
  canEdit,
  onStart,
  onFinish,
  onChangeMatchup,
  onRemove,
  onStop,
  courts = [],
  onRename = null,
}) {
  const [isEditing, setIsEditing] = useState(false);
  const [isStopping, setIsStopping] = useState(false);
  const [isRenaming, setIsRenaming] = useState(false);
  // Every state's header shows the court's name and, for admins, its rename
  // button (the rename dialog opens over the page, whatever the court's state).
  const header = (props) => (
    <>
      <CourtHeader court={court} onRename={onRename ? () => setIsRenaming(true) : null} {...props} />
      {isRenaming && (
        <CourtForm
          courts={courts}
          court={court}
          onSave={(name) => {
            onRename(name);
            setIsRenaming(false);
          }}
          onCancel={() => setIsRenaming(false)}
        />
      )}
    </>
  );
  const kickoff = useKickoff(court);

  function handleSaveMatchup(playerIds) {
    onChangeMatchup(playerIds);
    setIsEditing(false);
  }

  if (isEditing && canEdit) {
    return (
      <div className="court court-editing">
        {header({ label: 'Edit matchup' })}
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

  // An ended event's courts are closed, whatever was on them.
  if (closed) {
    return (
      <div className="court court-closed">
        {header({ label: 'Closed' })}
        <p className="empty">Event ended.</p>
      </div>
    );
  }

  if (!players) {
    return (
      <div className="court">
        {header({ label: 'Open' })}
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
        {header({ label: 'Next up', players })}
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
    <div className={kickoff === null ? 'court court-active' : 'court court-active court-kickoff'}>
      {kickoff !== null && <Kickoff count={kickoff} players={players} />}
      {header({ label: 'In play', players, startedAt: court.startedAt })}
      <MatchedBy rule={court.matchedBy} />
      {canEdit ? (
        <>
          <ScoreForm players={players} partners={partners} onSubmit={onFinish} />
          <div className="court-actions">
            <button className="text-button" onClick={() => setIsEditing(true)}>
              Change matchup
            </button>
            {onStop && (
              <button className="text-button danger" onClick={() => setIsStopping(true)}>
                Stop match
              </button>
            )}
          </div>
          {isStopping && (
            <ConfirmDialog
              title={`Stop the match on ${courtLabel(court)}?`}
              confirmLabel="Stop match"
              danger
              onConfirm={() => {
                setIsStopping(false);
                onStop();
              }}
              onCancel={() => setIsStopping(false)}
            >
              <p className="dialog-text">
                No result is recorded. The players stay on the court as Next up, so you can
                change the matchup, remove the court or start again.
              </p>
            </ConfirmDialog>
          )}
        </>
      ) : (
        <Matchup players={players} partners={partners} />
      )}
    </div>
  );
}

/** The countdown laid over a court whose next match just started by itself. */
function Kickoff({ count, players }) {
  const [teamA, teamB] = splitIntoTeams(players);
  return (
    <div className="kickoff" role="status" aria-live="assertive">
      <span className="kickoff-label">Next match starting</span>
      {/* A new key each tick replays the pop-in. */}
      <span key={count} className={count === 0 ? 'kickoff-count kickoff-play' : 'kickoff-count'}>
        {count === 0 ? 'Play!' : count}
      </span>
      <span className="kickoff-teams">
        <span>
          <TeamNames team={teamA} />
        </span>
        <span className="versus">vs</span>
        <span>
          <TeamNames team={teamB} />
        </span>
      </span>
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
        <TeamNames team={teamA} />
        <TeamUpTag team={teamA} partners={partners} />
      </span>
      <div className="versus">vs</div>
      <span className="team-names">
        <TeamNames team={teamB} />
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

function CourtHeader({ court, onRename, label, players, startedAt }) {
  const skills = new Set(players?.map((p) => p.skill));

  return (
    <div className="court-header">
      <div className="court-title">
        <h3>{courtLabel(court)}</h3>
        {onRename && (
          <button
            className="icon-button court-rename"
            onClick={onRename}
            aria-label={`Rename ${courtLabel(court)}`}
            title="Rename court"
          >
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4zM13.5 6.5l4 4" />
            </svg>
          </button>
        )}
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

  // The organizer checks results before saving (they can be corrected later
  // from Match History).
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
          <p className="dialog-note">
            If it&apos;s wrong, you can correct it later from Match History.
          </p>
        </ConfirmDialog>
      )}
    </form>
  );
}

function ResultLine({ team, score, won }) {
  return (
    <div className={won ? 'result-line winner' : 'result-line'}>
      <span className="team-names">
        <TeamNames team={team} />
      </span>
      <span className="result-score">{score}</span>
    </div>
  );
}

function TeamRow({ team, partners, score, onChange }) {
  const names = teamNames(team);

  return (
    <div className="team-row">
      <span className="team-names">
        <TeamNames team={team} />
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
