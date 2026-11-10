import { isPlaying, isTakingPart, teamUpPlayerIds, unrankedIds } from '../state/tournamentReducer';
import { buildPartners } from '../utils/matchmaking';
import { rankingOf } from '../utils/leaderboard';
import Header from './Header';
import AddPlayerForm from './AddPlayerForm';
import PlayerQueue from './PlayerQueue';
import CourtList from './CourtList';
import Leaderboard from './Leaderboard';
import MatchHistory from './MatchHistory';
import OnHoldList from './OnHoldList';
import StartMatches from './StartMatches';
import ComingUp from './ComingUp';
import ResultsShowcase from './ResultsShowcase';
import HideTeamUps from './HideTeamUps';

/**
 * The whole event screen. Viewers (canEdit false) see the same event live,
 * without any of the controls that change it.
 *
 * `event` (when there is one) supplies the name, status and capacity;
 * `nav` sits above the header; `eventBar` and `banner` are shown under it.
 */
export default function TournamentView({
  state,
  dispatch,
  canEdit,
  status = 'live',
  organizer,
  event = null,
  nav = null,
  members = null,
  onAddPlayer = null,
  eventBar = null,
  banner = null,
}) {
  // Removed players stay on the leaderboard but no longer count as taking
  // part; neither do players on the waitlist.
  const allPlayers = Object.values(state.players);
  const activePlayers = allPlayers.filter(isTakingPart);
  // The waitlist only shows on the leaderboard for anyone who has played.
  const rankedPlayers = allPlayers.filter((p) => !p.waitlisted || p.wins + p.losses > 0);
  const queuedPlayers = state.queue.map((id) => state.players[id]);
  // Events saved before the hold list existed don't have one.
  const heldPlayers = (state.onHold ?? []).map((id) => state.players[id]);
  // Team-up partners, looked up by player id.
  const partners = buildPartners(state.teams ?? []);
  const partnerOf = (id) => state.players[partners.get(id)] ?? null;
  // Match history stores names, so guests are looked up by name there.
  const guestNames = new Set(
    allPlayers.filter((p) => p.memberType === 'guest').map((p) => p.name.toLowerCase())
  );
  const capacity = event?.capacity;
  const ended = event?.status === 'ended';
  // An ended event reopened for edits only takes corrections (results and
  // levels); everything that runs play stays off.
  const canPlay = canEdit && !ended;
  const full =
    capacity && activePlayers.length >= capacity
      ? `Event is full (${activePlayers.length}/${capacity}).`
      : null;
  // Team-up players can be left out of the rankings, even after the event
  // ends; the switch shows once someone has played as a Team-up.
  const unranked = unrankedIds(state);
  // The event's ranking rule and minimum games, set in its details.
  const ranking = rankingOf(event);
  const hasTeamUps = teamUpPlayerIds(state).size > 0;
  const hideTeamUps = Boolean(state.hideTeamUps);
  const setHideTeamUps = canEdit || (organizer?.isOrganizer && ended)
    ? (on) => dispatch({ type: 'SET_HIDE_TEAM_UPS', on })
    : null;
  const setSkill = canEdit
    ? (playerId, skill) => dispatch({ type: 'SET_SKILL', playerId, skill })
    : null;

  function handleReset() {
    if (window.confirm('Reset the event? This clears all players, courts and results.')) {
      dispatch({ type: 'RESET_EVENT' });
    }
  }

  return (
    <main className="app view-enter">
      {nav}
      <Header
        playerCount={activePlayers.length}
        capacity={capacity}
        activeCourts={state.courts.filter(isPlaying).length}
        totalCourts={state.courts.length}
        matchesPlayed={state.matchHistory.length}
        status={status}
        eventStatus={event?.status}
        eventName={event?.name}
        organizer={organizer}
        onReset={canPlay && !organizer?.subEventId ? handleReset : null}
      />

      {eventBar}
      {banner}

      {canPlay && (
        <section className="panel">
          <h2>Add Player</h2>
          <AddPlayerForm
            onAdd={
              onAddPlayer ??
              ((name, details) =>
                dispatch({ type: 'ADD_PLAYER', hold: true, player: { id: crypto.randomUUID(), name, skill: details.skill } }))
            }
            full={full}
            members={members}
            taken={allPlayers.filter((p) => !p.removed).map((p) => p.name)}
          />
        </section>
      )}

      {ended && (
        <ResultsShowcase
          event={event}
          players={allPlayers}
          matches={state.matchHistory.length}
          unrankedIds={unranked}
          ranking={ranking}
          hideTeamUps={hideTeamUps}
          onHideTeamUps={setHideTeamUps}
          showTeamUpsToggle={hasTeamUps || hideTeamUps}
        />
      )}

      <MatchDetails ended={ended} open={Boolean(event?.editing)} count={state.matchHistory.length}>
        <div className="layout">
          <section className={ended ? 'panel panel-closed' : 'panel'}>
            <div className="panel-head">
              <h2>Courts</h2>
              {ended ? (
                <span className="closed-chip">Closed</span>
              ) : canEdit ? (
                <label className="auto-start" title="Start each court's next match as soon as its result is recorded">
                  <span>Auto-start</span>
                  <span className="switch">
                    <input
                      type="checkbox"
                      role="switch"
                      checked={Boolean(state.autoStart)}
                      onChange={(e) => dispatch({ type: 'SET_AUTO_START', on: e.target.checked })}
                      aria-label="Auto-start next match"
                    />
                    <span className="switch-track" aria-hidden="true" />
                  </span>
                </label>
              ) : (
                state.autoStart && <span className="auto-start-chip">⚡ Auto-start on</span>
              )}
            </div>
            {ended && (
              <p className="closed-note">
                This event has ended, so its courts are closed. Matches still being played were
                cancelled and not recorded.
              </p>
            )}
            {state.autoStart && canPlay && (
              <p className="auto-start-note">
                Each court&apos;s next match starts as soon as its result is recorded.
              </p>
            )}
            {state.playStarted === false && !ended && (
              <StartMatches
                waiting={queuedPlayers.length}
                courts={state.courts.length}
                onStart={canPlay ? () => dispatch({ type: 'START_PLAY' }) : null}
              />
            )}
            <CourtList
              waitingForStart={state.playStarted === false}
              closed={ended}
              courts={state.courts}
              players={state.players}
              queuedPlayers={queuedPlayers}
              partners={partners}
              canEdit={canPlay}
              onStart={(courtId) =>
                dispatch({
                  type: 'START_MATCH',
                  courtId,
                  startedAt: new Date().toISOString(),
                })
              }
              onFinish={(courtId, scores) =>
                dispatch({
                  type: 'FINISH_MATCH',
                  courtId,
                  scores,
                  finishedAt: new Date().toISOString(),
                })
              }
              onChangeMatchup={(courtId, playerIds) =>
                dispatch({ type: 'CHANGE_MATCHUP', courtId, playerIds })
              }
              onRemove={(courtId) => dispatch({ type: 'REMOVE_COURT', courtId })}
              onStop={(courtId) => dispatch({ type: 'STOP_MATCH', courtId })}
              onAdd={(name) => dispatch({ type: 'ADD_COURT', name })}
            onRename={(courtId, name) => dispatch({ type: 'RENAME_COURT', courtId, name })}
            />
          </section>

          <section className="panel">
            <div className="panel-head">
              <h2>
                Up Next <span className="count">{queuedPlayers.length}</span>
              </h2>
              {canPlay && heldPlayers.length > 0 && (
                <button
                  className="text-button hold-jump"
                  onClick={() => document.getElementById('on-hold')?.scrollIntoView({ behavior: 'smooth' })}
                >
                  {heldPlayers.length} on hold ↓
                </button>
              )}
            </div>
            {!ended && <ComingUp state={state} partners={partners} />}
            <PlayerQueue
              players={queuedPlayers}
              partnerOf={partnerOf}
              onSetSkill={setSkill}
              onHold={canPlay ? (playerId) => dispatch({ type: 'HOLD_PLAYER', playerId }) : null}
              onRemove={
                canPlay ? (playerId) => dispatch({ type: 'REMOVE_PLAYER', playerId }) : null
              }
            />
          </section>
        </div>

        {/* An ended event's rankings are in the results above. */}
        <div className={ended ? undefined : 'layout layout-results'}>
          {!ended && (
            <section className="panel">
              <div className="panel-head">
                <h2>Leaderboard</h2>
                {(hasTeamUps || hideTeamUps) && (
                  <HideTeamUps on={hideTeamUps} onChange={setHideTeamUps} />
                )}
              </div>
              <Leaderboard
                players={rankedPlayers}
                heldIds={state.onHold ?? []}
                unrankedIds={unranked}
                ranking={ranking}
              />
            </section>
          )}

          <section className="panel">
            <h2>
              Match History <span className="count">{state.matchHistory.length}</span>
            </h2>
            <MatchHistory
              matches={state.matchHistory}
              guestNames={guestNames}
              showChanges={Boolean(organizer?.isOwner)}
              onEdit={
                canEdit
                  ? (matchId, scores) =>
                      dispatch({ type: 'EDIT_RESULT', matchId, scores, editedAt: new Date().toISOString() })
                  : null
              }
            />
          </section>
        </div>

        {/* Viewers only see the hold list when someone is on it. */}
        {(canPlay || heldPlayers.length > 0) && (
          <section className="panel" id="on-hold">
            <h2>
              On Hold <span className="count">{heldPlayers.length}</span>
            </h2>
            <OnHoldList
              players={heldPlayers}
              partnerOf={partnerOf}
              onSetSkill={setSkill}
              onReturn={canPlay ? (playerId) => dispatch({ type: 'RETURN_PLAYER', playerId }) : null}
              onReturnAll={canPlay ? () => dispatch({ type: 'RETURN_ALL' }) : null}
              onTeamUp={canPlay ? (playerIds) => dispatch({ type: 'TEAM_UP', playerIds }) : null}
              onCancelTeamUp={
                canPlay ? (playerId) => dispatch({ type: 'CANCEL_TEAM_UP', playerId }) : null
              }
            />
          </section>
        )}
      </MatchDetails>
    </main>
  );
}

/**
 * On an ended event, the match details (courts, queue, history) sit below the
 * results, folded away; they open by themselves while it's reopened for edits.
 */
function MatchDetails({ ended, open, count, children }) {
  if (!ended) return children;
  return (
    <details className="match-details" open={open}>
      <summary>
        <span>Match details</span>
        <span className="match-details-count">
          {count} {count === 1 ? 'match' : 'matches'}
        </span>
      </summary>
      {children}
    </details>
  );
}
