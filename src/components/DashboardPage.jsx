import { useState } from 'react';
import { formatFee } from '../utils/eventInfo';
import MemberBadge from './MemberBadge';

export const RANGE_OPTIONS = [
  ['30d', '30 days'],
  ['90d', '3 months'],
  ['all', 'All time'],
];
const RANGE_KEY = 'skibidinks-dashboard-range';

// The range is remembered on this device; storage is a convenience only.
export function readRange() {
  try {
    const saved = localStorage.getItem(RANGE_KEY);
    return RANGE_OPTIONS.some(([id]) => id === saved) ? saved : '30d';
  } catch {
    return '30d';
  }
}

export function writeRange(range) {
  try {
    localStorage.setItem(RANGE_KEY, range);
  } catch {
    // Ignore: see readRange.
  }
}

const RANKINGS_SHOWN = 20;
const LIST_SHOWN = 8;

const shortDate = (iso) => new Date(iso).toLocaleDateString([], { month: 'short', day: 'numeric' });
const longDate = (iso) =>
  new Date(iso).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
const percent = (p) => (p.games ? Math.round((p.wins / p.games) * 100) : 0);
const diff = (p) => p.pointsFor - p.pointsAgainst;
const signed = (n) => (n > 0 ? `+${n}` : String(n));

/**
 * The organizers' Dashboard: how open plays are going over a time range
 * (`range`, changed with `onRange`). `data` comes from the server (see
 * worker/dashboard.js), or is null while it loads.
 */
export default function DashboardPage({ range, onRange, data, onOpenEvent, onOpenPlays, onMembers }) {
  const rangeLabel = RANGE_OPTIONS.find(([id]) => id === range)?.[1] ?? '';

  return (
    <div className="dashboard">
      <div className="segmented dashboard-range" role="group" aria-label="Time range">
        {RANGE_OPTIONS.map(([id, label]) => (
          <button key={id} aria-pressed={range === id} onClick={() => onRange(id)}>
            {label}
          </button>
        ))}
      </div>

      {!data ? (
        <p className="empty dashboard-loading">Loading dashboard…</p>
      ) : data.overview.events === 0 ? (
        <section className="panel dashboard-empty">
          <h2>No events in this period</h2>
          <p className="empty">Numbers show up here once an event has been played.</p>
          <button className="ghost small" onClick={onOpenPlays}>
            Go to Open Plays
          </button>
        </section>
      ) : (
        <>
          <Overview overview={data.overview} rangeLabel={rangeLabel} />
          <Attendance trend={data.trend} onOpenEvent={onOpenEvent} />
          <Rankings rankings={data.rankings} />
          <Activity activity={data.activity} onMembers={onMembers} showNewcomers={range !== 'all'} />
          <Collections collections={data.collections} onOpenEvent={onOpenEvent} />
        </>
      )}
    </div>
  );
}

function Overview({ overview, rangeLabel }) {
  const { previous } = overview;
  const tiles = [
    { key: 'events', label: 'Events held', value: overview.events },
    { key: 'matches', label: 'Matches played', value: overview.matches },
    { key: 'players', label: 'Players', value: overview.players },
    { key: 'avgPlayers', label: 'Avg players per event', value: overview.avgPlayers },
    {
      key: 'avgMatchMs',
      label: 'Avg match length',
      value: overview.avgMatchMs,
      format: (ms) => (ms == null ? '—' : `${Math.round(ms / 60_000)} min`),
      // Shorter or longer matches aren't better or worse.
      neutral: true,
    },
    { key: 'newGuests', label: 'New guests', value: overview.newGuests },
  ];

  return (
    <section className="dashboard-tiles" aria-label="Overview">
      {tiles.map((tile) => (
        <div className="dashboard-tile" key={tile.key}>
          <span className="dashboard-tile-value">{tile.format ? tile.format(tile.value) : tile.value}</span>
          <span className="dashboard-tile-label">{tile.label}</span>
          {previous && <Change now={tile.value} before={previous[tile.key]} neutral={tile.neutral} rangeLabel={rangeLabel} />}
        </div>
      ))}
    </section>
  );
}

/** "▲ 12% vs previous 30 days"; with nothing before to compare, "New this period". */
function Change({ now, before, neutral, rangeLabel }) {
  const period = `previous ${rangeLabel}`;
  if (now == null || before == null || before === 0) {
    return <span className="dashboard-change">New this period</span>;
  }
  const change = Math.round(((now - before) / before) * 100);
  const tone = neutral || change === 0 ? '' : change > 0 ? ' up' : ' down';
  const arrow = change > 0 ? '▲' : change < 0 ? '▼' : '';
  return (
    <span className={`dashboard-change${tone}`}>
      {arrow && <span aria-hidden="true">{arrow} </span>}
      {change > 0 ? '+' : ''}
      {change}% vs {period}
    </span>
  );
}

/** Players per event, members and guests stacked, oldest on the left. */
function Attendance({ trend, onOpenEvent }) {
  const [showTable, setShowTable] = useState(false);
  const highest = Math.max(1, ...trend.map((e) => e.members + e.guests));
  const step = highest > 40 ? 20 : highest > 20 ? 10 : 5;
  const top = Math.ceil(highest / step) * step;
  const ticks = Array.from({ length: top / step + 1 }, (_, i) => i * step).reverse();
  // Dates under a few bars only, so they never run together; the tooltip
  // and the table give every one.
  const stride = Math.max(1, Math.ceil(trend.length / 5));
  const labelled = (i) => i % stride === 0 || i === trend.length - 1;
  const tip = (e) =>
    `${e.name}, ${longDate(e.date)}: ${e.members + e.guests} players (${e.members} members, ${e.guests} guests)`;

  return (
    <section className="panel dashboard-section" aria-labelledby="attendance-title">
      <div className="dashboard-section-head">
        <h2 id="attendance-title">Attendance</h2>
        <ul className="chart-legend" aria-label="Legend">
          <li>
            <span className="chart-swatch chart-swatch-member" aria-hidden="true" />
            Members
          </li>
          <li>
            <span className="chart-swatch chart-swatch-guest" aria-hidden="true" />
            Guests
          </li>
        </ul>
      </div>
      <p className="dashboard-hint">Players at each event. Tap a bar to open the event.</p>

      {showTable ? (
        <div className="dashboard-table-wrap">
          <table className="dashboard-table">
            <thead>
              <tr>
                <th scope="col">Event</th>
                <th scope="col">Date</th>
                <th scope="col" className="num">Members</th>
                <th scope="col" className="num">Guests</th>
                <th scope="col" className="num">Total</th>
              </tr>
            </thead>
            <tbody>
              {trend.map((e) => (
                <tr key={e.eventId}>
                  <td>{e.name}</td>
                  <td>{shortDate(e.date)}</td>
                  <td className="num">{e.members}</td>
                  <td className="num">{e.guests}</td>
                  <td className="num">{e.members + e.guests}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="attendance-chart">
          <div className="attendance-axis" aria-hidden="true">
            {ticks.map((t) => (
              <span key={t}>{t}</span>
            ))}
          </div>
          <div className="attendance-plot">
            <div className="attendance-grid" aria-hidden="true">
              {ticks.map((t) => (
                <span key={t} />
              ))}
            </div>
            <ol className="attendance-bars" style={{ '--bars': trend.length }}>
              {trend.map((e, i) => {
                const total = e.members + e.guests;
                return (
                  <li key={e.eventId}>
                    <button
                      className="attendance-bar"
                      onClick={() => onOpenEvent(e.eventId)}
                      aria-label={tip(e)}
                      data-tip={tip(e)}
                    >
                      <span className="attendance-stack" style={{ height: `${(total / top) * 100}%` }}>
                        {e.guests > 0 && <span className="attendance-guests" style={{ flexGrow: e.guests }} />}
                        {e.members > 0 && <span className="attendance-members" style={{ flexGrow: e.members }} />}
                      </span>
                    </button>
                    <span className="attendance-date" aria-hidden="true">
                      {labelled(i) ? shortDate(e.date) : ''}
                    </span>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      )}
      <button className="text-button dashboard-toggle" onClick={() => setShowTable((v) => !v)}>
        {showTable ? 'Show chart' : 'Show as table'}
      </button>
    </section>
  );
}

const SORTS = {
  rank: null,
  events: (a, b) => b.events - a.events,
  games: (a, b) => b.games - a.games,
  wins: (a, b) => b.wins - a.wins || a.losses - b.losses,
  rate: (a, b) => percent(b) - percent(a),
  diff: (a, b) => diff(b) - diff(a),
};

/** Records added up across the range's events, ranked by win %. */
function Rankings({ rankings }) {
  const [sort, setSort] = useState('rank');
  const [showAll, setShowAll] = useState(false);
  const ranked = rankings.players.map((p, i) => ({ ...p, rank: i + 1 }));
  const sorted = SORTS[sort] ? [...ranked].sort((a, b) => SORTS[sort](a, b) || a.rank - b.rank) : ranked;
  const shown = showAll ? sorted : sorted.slice(0, RANKINGS_SHOWN);

  const header = (id, label, className = 'num') => (
    <th scope="col" className={className} aria-sort={sort === id ? (id === 'rank' ? 'ascending' : 'descending') : undefined}>
      <button className="dashboard-sort" onClick={() => setSort(id)}>
        {label}
      </button>
    </th>
  );

  return (
    <section className="panel dashboard-section" aria-labelledby="rankings-title">
      <h2 id="rankings-title">
        Overall rankings <span className="count">{ranked.length}</span>
      </h2>
      <p className="dashboard-hint">
        Every event in this period added up. Ranked by win %; players need {rankings.min} games
        (half the most played) to rank above the rest. Tap a column to sort.
      </p>
      {ranked.length === 0 ? (
        <p className="empty">No games played yet.</p>
      ) : (
        <div className="dashboard-table-wrap">
          <table className="dashboard-table">
            <thead>
              <tr>
                {header('rank', '#')}
                <th scope="col">Player</th>
                {header('events', 'Events')}
                {header('games', 'Games')}
                {header('wins', 'W–L')}
                {header('rate', 'Win %')}
                {header('diff', '+/−')}
              </tr>
            </thead>
            <tbody>
              {shown.map((p) => (
                <tr key={p.key}>
                  <td className="num">{p.rank}</td>
                  <td>
                    <span className="dashboard-name">
                      {p.name}
                      {/* Like the leaderboard, only guests are tagged. */}
                      {p.type === 'guest' && <MemberBadge type="guest" />}
                      {!p.qualified && (
                        <span className="few-games" title={`Needs ${rankings.min} games to rank above the rest`}>
                          &lt;{rankings.min} games
                        </span>
                      )}
                    </span>
                  </td>
                  <td className="num">{p.events}</td>
                  <td className="num">{p.games}</td>
                  <td className="num">
                    {p.wins}–{p.losses}
                  </td>
                  <td className="num">{percent(p)}%</td>
                  <td className="num">{signed(diff(p))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {ranked.length > RANKINGS_SHOWN && (
        <button className="text-button dashboard-toggle" onClick={() => setShowAll((v) => !v)}>
          {showAll ? `Show top ${RANKINGS_SHOWN}` : `Show all ${ranked.length}`}
        </button>
      )}
    </section>
  );
}

// Over all time everyone is new, so New faces only shows for a recent range.
function Activity({ activity, onMembers, showNewcomers }) {
  return (
    <section className="dashboard-activity" aria-label="Player activity">
      <PeopleList
        title="Regulars"
        hint="Most events attended"
        people={activity.regulars}
        detail={(p) => `${p.events} events`}
        empty="No one has come to 2+ events yet."
      />
      <PeopleList
        title="Guests who come often"
        hint="3+ events: worth inviting to be members"
        people={activity.frequentGuests}
        detail={(p) => `${p.events} events`}
        empty="No guest has come to 3+ events."
        action={activity.frequentGuests.length > 0 && (
          <button className="text-button" onClick={onMembers}>
            Make members in Members ›
          </button>
        )}
      />
      <PeopleList
        title="Haven’t played in 30+ days"
        hint="Active members"
        people={activity.lapsedMembers}
        detail={(p) => (p.lastPlayed ? `Last ${shortDate(p.lastPlayed)}` : 'Never played')}
        empty="Every member has played in the last 30 days."
      />
      {showNewcomers && (
        <PeopleList
          title="New faces"
          hint="First event in this period"
          people={activity.newcomers}
          detail={(p) => `${p.events} ${p.events === 1 ? 'event' : 'events'}`}
          empty="No one new in this period."
        />
      )}
    </section>
  );
}

function PeopleList({ title, hint, people, detail, empty, action = null }) {
  const [showAll, setShowAll] = useState(false);
  const shown = showAll ? people : people.slice(0, LIST_SHOWN);
  return (
    <div className="panel dashboard-list">
      <h3>
        {title} <span className="count">{people.length}</span>
      </h3>
      <p className="dashboard-hint">{hint}</p>
      {people.length === 0 ? (
        <p className="empty">{empty}</p>
      ) : (
        <ul>
          {shown.map((p) => (
            <li key={p.key}>
              <span className="dashboard-name">
                {p.name}
                {p.type === 'guest' && <MemberBadge type="guest" />}
              </span>
              <span className="dashboard-detail">{detail(p)}</span>
            </li>
          ))}
        </ul>
      )}
      {people.length > LIST_SHOWN && (
        <button className="text-button dashboard-toggle" onClick={() => setShowAll((v) => !v)}>
          {showAll ? 'Show fewer' : `Show all ${people.length}`}
        </button>
      )}
      {action}
    </div>
  );
}

/** Expected fees per ended event; the app doesn't know who actually paid. */
function Collections({ collections, onOpenEvent }) {
  return (
    <section className="panel dashboard-section" aria-labelledby="collections-title">
      <h2 id="collections-title">Collections</h2>
      <p className="dashboard-hint">
        Expected from each event&apos;s fee × the players who came. The app doesn&apos;t track who
        actually paid.
      </p>
      {collections.events.length === 0 ? (
        <p className="empty">No ended events in this period.</p>
      ) : (
        <div className="dashboard-table-wrap">
          <table className="dashboard-table">
            <thead>
              <tr>
                <th scope="col">Event</th>
                <th scope="col">Date</th>
                <th scope="col" className="num">Fee</th>
                <th scope="col" className="num">Players</th>
                <th scope="col" className="num">Expected</th>
              </tr>
            </thead>
            <tbody>
              {collections.events.map((e) => (
                <tr key={e.eventId}>
                  <td>
                    <button className="text-button dashboard-event-link" onClick={() => onOpenEvent(e.eventId)}>
                      {e.name}
                    </button>
                  </td>
                  <td>{shortDate(e.date)}</td>
                  <td className="num">{formatFee(e.fee)}</td>
                  <td className="num">{e.players}</td>
                  <td className="num">{e.fee > 0 ? formatFee(e.expected) : '—'}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row" colSpan={4}>
                  Total expected
                </th>
                <td className="num">{collections.total > 0 ? formatFee(collections.total) : '₱0'}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </section>
  );
}
