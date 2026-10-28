import { useLiveTournament } from './state/useLiveTournament';
import TournamentView from './components/TournamentView';

export default function App() {
  const { state, status, dispatch, canEdit, organizer } = useLiveTournament();

  if (!state) {
    return (
      <main className="app">
        <p className="loading">
          {status === 'offline' ? 'Can’t reach the live event. Retrying…' : 'Connecting to the live event…'}
        </p>
      </main>
    );
  }

  return (
    <TournamentView
      state={state}
      dispatch={dispatch}
      canEdit={canEdit}
      status={status}
      organizer={organizer}
    />
  );
}
