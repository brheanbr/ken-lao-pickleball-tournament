import { isPlaying } from '../state/tournamentReducer';
import { buildPartners } from '../utils/matchmaking';
import Header from './Header';
import AddPlayerForm from './AddPlayerForm';
import PlayerQueue from './PlayerQueue';
import CourtList from './CourtList';
import Leaderboard from './Leaderboard';
import MatchHistory from './MatchHistory';
import OnHoldList from './OnHoldList';

/**
 * The whole event screen. Viewers (canEdit false) see the same event live,
 * without any of the controls that change it.
 */
export default function TournamentView({ state, dispatch, canEdit, status = 'live', organizer }) {
  // Removed players stay on the leaderboard but no longer count as taking part.
  const allPlayers = Object.values(state.players);
  const activePlayers = allPlayers.filter((p) => !p.removed);
  const queuedPlayers = state.queue.map((id) => state.players[id]);
  // Events saved before the hold list existed don't have one.
  const heldPlayers = (state.onHold ?? []).map((id) => state.players[id]);
  // Team-up partners, looked up by player id.
  const partners = buildPartners(state.teams ?? []);
  const partnerOf = (id) => state.players[partners.get(id)] ?? null;

  function handleReset() {
    if (window.confirm('Reset the event? This clears all players, courts and results.')) {
      dispatch({ type: 'RESET_EVENT' });
    }
  }

  return (
    <main className="app">
      <Header
        playerCount={activePlayers.length}
        activeCourts={state.courts.filter(isPlaying).length}
        totalCourts={state.courts.length}
        matchesPlayed={state.matchHistory.length}
        status={status}
        organizer={organizer}
        onReset={canEdit ? handleReset : null}
      />

      {canEdit && (
        <section className="panel">
          <h2>Add Player</h2>
          <AddPlayerForm
            onAdd={(player) => dispatch({ type: 'ADD_PLAYER', player })}
          />
        </section>
      )}

      <div className="layout">
        <section className="panel">
          <h2>Courts</h2>
          <CourtList
            courts={state.courts}
            players={state.players}
            queuedPlayers={queuedPlayers}
            partners={partners}
            canEdit={canEdit}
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
            onAdd={() => dispatch({ type: 'ADD_COURT' })}
          />
        </section>

        <section className="panel">
          <h2>
            Up Next <span className="count">{queuedPlayers.length}</span>
          </h2>
          <PlayerQueue
            players={queuedPlayers}
            partnerOf={partnerOf}
            onHold={canEdit ? (playerId) => dispatch({ type: 'HOLD_PLAYER', playerId }) : null}
            onRemove={
              canEdit ? (playerId) => dispatch({ type: 'REMOVE_PLAYER', playerId }) : null
            }
          />
        </section>
      </div>

      <div className="layout layout-results">
        <section className="panel">
          <h2>Leaderboard</h2>
          <Leaderboard players={allPlayers} heldIds={state.onHold ?? []} />
        </section>

        <section className="panel">
          <h2>
            Match History <span className="count">{state.matchHistory.length}</span>
          </h2>
          <MatchHistory matches={state.matchHistory} />
        </section>
      </div>

      {/* Viewers only see the hold list when someone is on it. */}
      {(canEdit || heldPlayers.length > 0) && (
        <section className="panel">
          <h2>
            On Hold <span className="count">{heldPlayers.length}</span>
          </h2>
          <OnHoldList
            players={heldPlayers}
            partnerOf={partnerOf}
            onReturn={canEdit ? (playerId) => dispatch({ type: 'RETURN_PLAYER', playerId }) : null}
            onTeamUp={canEdit ? (playerIds) => dispatch({ type: 'TEAM_UP', playerIds }) : null}
            onCancelTeamUp={
              canEdit ? (playerId) => dispatch({ type: 'CANCEL_TEAM_UP', playerId }) : null
            }
          />
        </section>
      )}
    </main>
  );
}
