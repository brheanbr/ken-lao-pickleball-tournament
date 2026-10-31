import { formatEventDate } from '../utils/eventDate';
import { initials } from '../utils/initials';
import { pointDiff, rankPlayers, winRate } from '../utils/leaderboard';
import { isTakingPart } from '../state/tournamentReducer';
import Medal from './Medal';
import MemberBadge from './MemberBadge';
import { isGuest } from './PlayerName';

// Shown 2nd, 1st, 3rd so the champion stands in the middle, highest.
const PODIUM_ORDER = [1, 0, 2];
const MEDALS = ['gold', 'silver', 'bronze'];
const PLACES = ['1st', '2nd', '3rd'];
const CONFETTI_PIECES = 28;
// The podium plus 4th–10th are highlighted; everyone below scrolls.
const HIGHLIGHTED = 10;

const percent = (player) => Math.round(winRate(player) * 100);
const signed = (n) => (n > 0 ? `+${n}` : String(n));
const played = (player) => player.wins + player.losses > 0;

/**
 * An ended event's results, front and centre: a celebratory header, the top
 * three on a podium, 4th to 10th highlighted, then everyone else in a
 * scrollable list (all in the same order as the leaderboard). `players` includes removed players, who keep their results.
 */
export default function ResultsShowcase({ event, players, matches }) {
  const ranked = rankPlayers(players.filter(played));
  const podium = ranked.slice(0, 3);
  const topTen = ranked.slice(3, HIGHLIGHTED);
  const others = ranked.slice(HIGHLIGHTED);
  const benched = players.filter((p) => !played(p) && isTakingPart(p));
  const taking = players.filter(isTakingPart).length;

  return (
    <section className="results" aria-label="Final results">
      <div className="confetti" aria-hidden="true">
        {Array.from({ length: CONFETTI_PIECES }, (_, i) => (
          <span key={i} />
        ))}
      </div>

      <header className="results-head">
        <p className="results-kicker">✦ Final results ✦</p>
        <h2>{event.name}</h2>
        <p className="results-meta">
          {formatEventDate(event.startsAt)} · {taking} {taking === 1 ? 'player' : 'players'} ·{' '}
          {matches} {matches === 1 ? 'match' : 'matches'}
        </p>
      </header>

      {podium.length ? (
        <ol className="results-podium" aria-label="Top three">
          {PODIUM_ORDER.filter((place) => podium[place]).map((place) => (
            <PodiumSpot key={place} player={podium[place]} place={place} />
          ))}
        </ol>
      ) : (
        <p className="results-empty">No matches were played.</p>
      )}

      {topTen.length > 0 && (
        <div className="rankings">
          <h3>Top 10</h3>
          <ol className="ranking-list ranking-top" start={4} aria-label="4th to 10th">
            {topTen.map((player, i) => (
              <RankRow key={player.id} player={player} rank={i + 4} />
            ))}
          </ol>
        </div>
      )}

      {others.length > 0 && (
        <div className="rankings rankings-others">
          <h3>
            Everyone else <span className="count">{others.length}</span>
          </h3>
          <ol
            className="ranking-list ranking-scroll"
            start={HIGHLIGHTED + 1}
            aria-label={`${HIGHLIGHTED + 1}th and below`}
            tabIndex={0}
          >
            {others.map((player, i) => (
              <RankRow key={player.id} player={player} rank={i + HIGHLIGHTED + 1} />
            ))}
          </ol>
        </div>
      )}

      {benched.length > 0 && (
        <p className="results-benched">
          Didn&apos;t play: {benched.map((p) => p.name).join(', ')}
        </p>
      )}
    </section>
  );
}

function PodiumSpot({ player, place }) {
  const champion = place === 0;
  return (
    <li className={`results-spot results-${MEDALS[place]}`}>
      {champion && (
        <span className="results-crown" aria-hidden="true">
          👑
        </span>
      )}
      <span className="results-avatar" aria-hidden="true">
        <span>{initials(player.name)}</span>
        <Medal place={place} />
      </span>
      <span className="results-name">
        <span className="visually-hidden">{PLACES[place]}: </span>
        {player.name}
        {isGuest(player) && <MemberBadge type="guest" />}
      </span>
      <span className="podium-wl">
        <span className="wins">{player.wins}W</span>
        <span className="losses">{player.losses}L</span>
      </span>
      <span className="results-stats">
        {percent(player)}% wins · {signed(pointDiff(player))}
      </span>
      <span className="results-step" aria-hidden="true">
        {champion ? (
          <>
            1st
            <small>Champion</small>
          </>
        ) : (
          PLACES[place]
        )}
      </span>
    </li>
  );
}

function RankRow({ player, rank }) {
  return (
    <li className="ranking-row">
      <span className="ranking-rank">{rank}</span>
      <span className={`person-avatar person-avatar-${player.memberType ?? 'member'}`} aria-hidden="true">
        {initials(player.name)}
      </span>
      <span className="ranking-name">
        <span className="ranking-name-text">{player.name}</span>
        {isGuest(player) && <MemberBadge type="guest" />}
        {player.removed && <span className="status-badge status-out">Out</span>}
      </span>
      <span className="ranking-record">
        {player.wins}–{player.losses}
      </span>
      <span className="ranking-rate">
        <span className="ranking-bar" aria-hidden="true">
          <span style={{ width: `${percent(player)}%` }} />
        </span>
        {percent(player)}%
      </span>
      <span className={pointDiff(player) > 0 ? 'ranking-diff positive' : pointDiff(player) < 0 ? 'ranking-diff negative' : 'ranking-diff'}>
        {signed(pointDiff(player))}
      </span>
    </li>
  );
}
