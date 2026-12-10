import { podiumGroups, podiumPlaces } from '../utils/leaderboard';
import { PodiumSpot, RankRow } from './ResultsShowcase';

export const RANKINGS_PERIODS = [
  ['all', 'All time'],
  ['30d', 'Monthly'],
  ['7d', 'Weekly'],
];

const TITLES = { all: 'All-time top players', '30d': 'Top players this month', '7d': 'Top players this week' };
// The podium plus the rest of the top 15.
const SHOWN = 15;

/**
 * The homepage's overall rankings: everyone's records added up across events
 * (see worker/dashboard.js buildRankings), the top three on a podium and the
 * rest of the top 15 below in their own scrolling box, so the podium stays in
 * view. `range` is the period ('all', '30d' or '7d'),
 * changed with `onRange`; `data` is null while it loads.
 */
export default function OverallRankings({ data, range, onRange }) {
  // Shaped like event players, so the results podium and rows can show them.
  const ranked = (data?.players ?? []).map((p, i) => ({ ...p, id: String(i), memberType: p.type }));
  const options = { rule: 'percent', min: data?.min };
  const spots = podiumPlaces(ranked, options);
  const podium = podiumGroups(spots);
  const rest = ranked.slice(spots.length, Math.max(SHOWN, spots.length));

  return (
    <section className="landing-section" aria-labelledby="rankings-heading">
      <div className="landing-heading-row">
        <h2 id="rankings-heading" className="landing-heading">
          Rankings
        </h2>
        <div className="segmented rankings-periods" role="group" aria-label="Rankings period">
          {RANKINGS_PERIODS.map(([id, label]) => (
            <button key={id} aria-pressed={range === id} onClick={() => onRange(id)}>
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="results rankings-board">
        <header className="results-head">
          <p className="results-kicker">Hall of fame</p>
          <h3 className="rankings-title">{TITLES[range]}</h3>
          {data && data.players.length > 0 && (
            <p className="results-meta">
              {data.events} {data.events === 1 ? 'event' : 'events'} · ranked by win % · players
              need {data.min} games to rank above the rest
            </p>
          )}
        </header>

        {!data ? (
          <p className="results-empty">Loading rankings…</p>
        ) : podium.length === 0 ? (
          <p className="results-empty">
            {range === 'all' ? 'Rankings show up once matches are played.' : 'No games played in this period yet.'}
          </p>
        ) : (
          <>
            <ol className="results-podium" aria-label="Top three">
              {podium.map((group) => (
                <PodiumSpot key={group.place} group={group} />
              ))}
            </ol>
            {rest.length > 0 && (
              // Focusable so the list scrolls with the keyboard too.
              <div
                className="rankings rankings-scroll"
                role="region"
                aria-label="More rankings"
                tabIndex={0}
              >
                <ol
                  className="ranking-list ranking-top"
                  start={spots.length + 1}
                  aria-label={`${spots.length + 1}th to ${spots.length + rest.length}th`}
                >
                  {rest.map((player, i) => (
                    <RankRow key={player.id} player={player} rank={spots.length + i + 1} options={options} />
                  ))}
                </ol>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
