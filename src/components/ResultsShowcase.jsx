import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { toPng } from 'html-to-image';
import { formatEventDate } from '../utils/eventDate';
import { initials } from '../utils/initials';
import {
  needsGames,
  podiumGroups,
  podiumPlaces,
  pointDiff,
  standings,
  winRate,
} from '../utils/leaderboard';
import { isTakingPart } from '../state/tournamentReducer';
import Medal from './Medal';
import HideTeamUps from './HideTeamUps';
import MemberBadge from './MemberBadge';
import { isGuest } from './PlayerName';
import { CLUB } from '../club';

const MEDALS = ['gold', 'silver', 'bronze'];
const PLACES = ['1st', '2nd', '3rd'];
const CONFETTI_PIECES = 28;
// The podium plus 4th–10th are highlighted; everyone below scrolls.
const HIGHLIGHTED = 10;

const percent = (player) => Math.round(winRate(player) * 100);
const signed = (n) => (n > 0 ? `+${n}` : String(n));
const played = (player) => player.wins + player.losses > 0;

/** "Halloween Open Play" → "halloween-open-play-results.png". */
export const resultsFileName = (name) =>
  `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'event'}-results.png`;

// The saved picture is always laid out at desktop width, whatever the device.
const PICTURE_WIDTH = 1000;

/**
 * An ended event's results, front and centre: a celebratory header, the top
 * three on a podium, 4th to 10th highlighted, then everyone else in a
 * scrollable list (all in the same order as the leaderboard). `players` includes removed players, who keep their results.
 * Players in a true tie share a medal ("Ana & Ben"); there are always at most
 * three medals.
 *
 * `unrankedIds` (Team-up players, when hidden) are listed greyed out at the
 * end. `hideTeamUps` and `onHideTeamUps` drive the organizer's switch.
 * `ranking` is the event's settings (see rankingOf).
 */
export default function ResultsShowcase({
  event,
  players,
  matches,
  unrankedIds = new Set(),
  hideTeamUps = false,
  onHideTeamUps = null,
  showTeamUpsToggle = false,
  ranking = {},
}) {
  const { ranked, excluded, options } = standings(players.filter(played), unrankedIds, ranking);
  const medalled = podiumPlaces(ranked, options).length;
  const podium = podiumGroups(podiumPlaces(ranked, options));
  const topTen = ranked.slice(medalled, Math.max(HIGHLIGHTED, medalled));
  const others = ranked.slice(medalled + topTen.length);
  const firstOther = medalled + topTen.length + 1;
  const benched = players.filter((p) => !played(p) && isTakingPart(p));
  const taking = players.filter(isTakingPart).length;
  const pictureRef = useRef(null);
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);

  // Saves the podium and Top 10 as a picture: a still copy, drawn off screen
  // at desktop width, with the club's name at the bottom.
  async function download() {
    setSaving(true);
    setSaveFailed(false);
    try {
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const picture = pictureRef.current;
      await Promise.all([...picture.querySelectorAll('img')].map((img) => img.decode?.().catch(() => {})));
      const options = {
        pixelRatio: 2,
        backgroundColor: getComputedStyle(document.body).backgroundColor,
      };
      // Safari can leave out fonts and images on the first drawing, so the
      // picture is drawn twice and the second one kept.
      await toPng(picture, options);
      const url = await toPng(picture, options);
      const link = document.createElement('a');
      link.href = url;
      link.download = resultsFileName(event.name);
      link.click();
    } catch {
      setSaveFailed(true);
    } finally {
      setSaving(false);
    }
  }

  const head = (
    <header className="results-head">
      <p className="results-kicker">✦ Final results ✦</p>
      <h2>{event.name}</h2>
      <p className="results-meta">
        {formatEventDate(event.startsAt)} · {taking} {taking === 1 ? 'player' : 'players'} ·{' '}
        {matches} {matches === 1 ? 'match' : 'matches'}
      </p>
    </header>
  );

  // The podium and Top 10: on the page, and all the saved picture shows.
  const top = (
    <>
      {podium.length ? (
        <ol className="results-podium" aria-label="Top three">
          {podium.map((group) => (
            <PodiumSpot key={group.place} group={group} />
          ))}
        </ol>
      ) : (
        <p className="results-empty">No matches were played.</p>
      )}

      {topTen.length > 0 && (
        <div className="rankings">
          <h3>Top 10</h3>
          <ol className="ranking-list ranking-top" start={medalled + 1} aria-label={`${medalled + 1}th to ${firstOther - 1}th`}>
            {topTen.map((player, i) => (
              <RankRow key={player.id} player={player} rank={i + medalled + 1} options={options} />
            ))}
          </ol>
        </div>
      )}
    </>
  );

  return (
    <section className="results" aria-label="Final results">
      <div className="confetti" aria-hidden="true">
        {Array.from({ length: CONFETTI_PIECES }, (_, i) => (
          <span key={i} />
        ))}
      </div>

      {head}

      <div className="results-toggle">
        {showTeamUpsToggle && <HideTeamUps on={hideTeamUps} onChange={onHideTeamUps} />}
        <button className="ghost small results-download" onClick={download} disabled={saving}>
          {saving ? 'Saving…' : '⬇ Download'}
        </button>
      </div>
      {saveFailed && (
        <p className="hint results-save-failed">
          Couldn&apos;t save the picture. Try again, or take a screenshot instead.
        </p>
      )}

      {top}

      {others.length > 0 && (
        <div className="rankings rankings-others">
          <h3>
            Everyone else <span className="count">{others.length}</span>
          </h3>
          <ol
            className="ranking-list ranking-scroll"
            start={firstOther}
            aria-label={`${firstOther}th and below`}
            tabIndex={0}
          >
            {others.map((player, i) => (
              <RankRow key={player.id} player={player} rank={i + firstOther} options={options} />
            ))}
          </ol>
        </div>
      )}

      {excluded.length > 0 && (
        <div className="rankings rankings-unranked">
          <h3>
            Not ranked: Team-up <span className="count">{excluded.length}</span>
          </h3>
          <ul className="ranking-list" aria-label="Not ranked: Team-up">
            {excluded.map((player) => (
              <RankRow key={player.id} player={player} rank="—" unranked />
            ))}
          </ul>
        </div>
      )}

      {benched.length > 0 && (
        <p className="results-benched">
          Didn&apos;t play: {benched.map((p) => p.name).join(', ')}
        </p>
      )}

      {/* The copy drawn for the saved picture, off screen while saving. */}
      {saving &&
        createPortal(
          <div className="results-picture" aria-hidden="true">
            <section
              ref={pictureRef}
              className="results results-capturing results-desktop"
              style={{ width: PICTURE_WIDTH }}
            >
              {head}
              {top}
              <p className="results-brand">
                <img src={CLUB.logo} alt="" />
                {CLUB.name} <span className="accent">{CLUB.sport}</span>
              </p>
            </section>
          </div>,
          document.body
        )}
    </section>
  );
}

/** One medal, with everyone who shares it ("Ana & Ben"). */
export function PodiumSpot({ group }) {
  const { place, players: [first, ...rest] } = group;
  const shared = rest.length > 0;
  const champion = place === 0;
  // Players in a tie have the same win % and points; W/L shows when it matches too.
  const sameRecord = rest.every((p) => p.wins === first.wins && p.losses === first.losses);
  return (
    <li className={`results-spot results-${MEDALS[place]}`}>
      {champion && (
        <span className="results-crown" aria-hidden="true">
          👑
        </span>
      )}
      <span className={shared ? 'results-avatar results-avatar-shared' : 'results-avatar'} aria-hidden="true">
        <span>{shared ? group.players.map((p) => initials(p.name)[0]).join('&') : initials(first.name)}</span>
        <Medal place={place} />
      </span>
      <span className="results-name">
        <span className="visually-hidden">{PLACES[place]}: </span>
        {group.players.map((player, i) => (
          <span key={player.id} className="results-name-part">
            {i > 0 && <span className="results-and">&</span>}
            {player.name}
            {isGuest(player) && <MemberBadge type="guest" />}
          </span>
        ))}
      </span>
      {sameRecord && (
        <span className="podium-wl">
          <span className="wins">{first.wins}W</span>
          <span className="losses">{first.losses}L</span>
        </span>
      )}
      <span className="results-stats">
        {percent(first)}% wins · {signed(pointDiff(first))}
      </span>
      <span className="results-step" aria-hidden="true">
        {champion ? (
          <>
            1st
            <small>{shared ? 'Champions' : 'Champion'}</small>
          </>
        ) : (
          PLACES[place]
        )}
      </span>
    </li>
  );
}

export function RankRow({ player, rank, unranked = false, options }) {
  return (
    <li className={unranked ? 'ranking-row ranking-row-unranked' : 'ranking-row'}>
      <span className="ranking-rank">{rank}</span>
      <span className={`person-avatar person-avatar-${player.memberType ?? 'member'}`} aria-hidden="true">
        {initials(player.name)}
      </span>
      <span className="ranking-name">
        <span className="ranking-name-text">{player.name}</span>
        {isGuest(player) && <MemberBadge type="guest" />}
        {player.removed && <span className="status-badge status-out">Out</span>}
        {unranked && <span className="status-badge status-team-up">Team-up</span>}
        {!unranked && needsGames(player, options) && (
          <span className="few-games" title={`Needs ${options.min} games to rank above the rest`}>
            &lt;{options.min} games
          </span>
        )}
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
