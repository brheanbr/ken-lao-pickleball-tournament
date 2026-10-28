import { useEffect, useReducer } from 'react';
import {
  tournamentReducer,
  initialState,
  isPlaying,
} from './state/tournamentReducer';
import { loadState, saveState } from './state/storage';
import Header from './components/Header';
import AddPlayerForm from './components/AddPlayerForm';
import PlayerQueue from './components/PlayerQueue';
import CourtList from './components/CourtList';
import Leaderboard from './components/Leaderboard';
import MatchHistory from './components/MatchHistory';

export default function App() {
  const [state, dispatch] = useReducer(tournamentReducer, initialState, loadState);

  useEffect(() => {
    saveState(state);
  }, [state]);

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
        onReset={handleReset}
      />

      <section className="panel">
        <h2>Add Player</h2>
        <AddPlayerForm
          onAdd={(player) => dispatch({ type: 'ADD_PLAYER', player })}
        />
      </section>

      <div className="layout">
        <section className="panel">
          <h2>Courts</h2>
          <CourtList
            courts={state.courts}
            players={state.players}
            queuedPlayers={queuedPlayers}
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
            onRemove={(playerId) => dispatch({ type: 'REMOVE_PLAYER', playerId })}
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
