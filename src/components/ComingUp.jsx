import { forecastMatches } from '../utils/forecast';
import { splitIntoTeams } from '../utils/matchmaking';

const teamNames = (team) => team.map((p) => p.name).join(' & ');

/**
 * The likely next match, forecast from who's waiting. Shown above Up Next so
 * players know roughly when they're on and with whom. Just one, to keep it
 * simple: further ahead the forecast changes too much to be useful.
 */
export default function ComingUp({ state, partners }) {
  const matches = forecastMatches(state, 1);
  if (matches.length === 0) return null;

  const isPair = ([a, b]) => partners.get(a.id) === b.id;

  return (
    <section className="coming-up" aria-label="Coming up">
      <h3>Coming up</h3>
      <ol>
        {matches.map((match) => {
          const [teamA, teamB] = splitIntoTeams(match);
          return (
            <li key={match.map((p) => p.id).join()}>
              <span className="coming-up-number">Next</span>
              <span className="coming-up-teams">
                <span className="team-names">
                  {teamNames(teamA)}
                  {isPair(teamA) && <span className="team-up-tag">🤝 Team-up</span>}
                </span>
                <span className="versus">vs</span>
                <span className="team-names">
                  {teamNames(teamB)}
                  {isPair(teamB) && <span className="team-up-tag">🤝 Team-up</span>}
                </span>
              </span>
            </li>
          );
        })}
      </ol>
      <p className="coming-up-note">Forecast from who&apos;s waiting; it can change as matches finish.</p>
    </section>
  );
}
