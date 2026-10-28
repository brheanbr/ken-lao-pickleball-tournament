import { isPlaying } from '../state/tournamentReducer';
import Header from './Header';
import AddPlayerForm from './AddPlayerForm';
import PlayerQueue from './PlayerQueue';
import CourtList from './CourtList';
import Leaderboard from './Leaderboard';
import MatchHistory from './MatchHistory';

/**
 * The whole event screen. Viewers (canEdit false) see the same event live,
 * without any of the controls that change it.
 */
export default function TournamentView({ state, dispatch, canEdit, status = 'live', organizer }) {
  const allPlayers = Object.values(state.players);
  const queuedPlayers = state.queue.map((id) => state.players[id]);

  function handleReset() {
    if (window.confirm('Reset the event? This clears all players, courts and results.')) {
      dispatch({ type: 'RESET_EVENT' });
    }
  }

  return (
    <main className="app">
      <Header
        playerCount={allPlayers.length}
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
            onRemove={
              canEdit ? (playerId) => dispatch({ type: 'REMOVE_PLAYER', playerId }) : null
            }
          />
        </section>
      </div>

      <div className="layout layout-results">
        <section className="panel">
          <h2>Leaderboard</h2>
          <Leaderboard players={allPlayers} />
        </section>

        <section className="panel">
          <h2>
            Match History <span className="count">{state.matchHistory.length}</span>
          </h2>
          <MatchHistory matches={state.matchHistory} />
        </section>
      </div>
    </main>
  );
}
