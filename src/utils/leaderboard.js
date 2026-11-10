export function pointDiff(player) {
  return player.pointsFor - player.pointsAgainst;
}

export function winRate(player) {
  const games = player.wins + player.losses;
  return games === 0 ? 0 : player.wins / games;
}

/** Games a player needs before they rank above those who've played less. */
export const MIN_RANKED_GAMES = 3;

/**
 * How an event ranks players: by win % ('percent', with a minimum number of
 * games) or by most wins ('wins').
 */
export const RANKING_RULES = ['percent', 'wins'];
// Auto minimum games: this many fewer than the most anyone has played.
export const AUTO_GAP = 2;
export const MAX_MIN_GAMES = 50;

const isMinGames = (value) =>
  value === 'auto' || (Number.isInteger(value) && value >= 1 && value <= MAX_MIN_GAMES);

/**
 * An event's ranking settings, `{ rule, minGames }`. Events from before these
 * settings rank by win % with a fixed minimum of 3, as they always did.
 */
export const rankingOf = (event) => ({
  rule: RANKING_RULES.includes(event?.ranking) ? event.ranking : 'percent',
  minGames: isMinGames(event?.minGames) ? event.minGames : MIN_RANKED_GAMES,
});

const gamesOf = (player) => player.wins + player.losses;

/**
 * The games a player needs to rank by win %: a set number, or for 'auto' 2
 * fewer than the most anyone has played, but never under 3.
 */
export function minGamesFor(players, setting = MIN_RANKED_GAMES) {
  if (setting !== 'auto') return setting;
  const highest = Math.max(0, ...players.map(gamesOf));
  return Math.max(MIN_RANKED_GAMES, highest - AUTO_GAP);
}

export const isQualified = (player, min = MIN_RANKED_GAMES) => gamesOf(player) >= min;

/**
 * Compares two players on everything that decides a standing. By win %:
 * qualified (`min` games) first, then win %, point differential and points
 * scored. By most wins: wins, then the same. 0 means a true tie.
 */
export function compareStanding(a, b, { rule = 'percent', min = MIN_RANKED_GAMES } = {}) {
  const first =
    rule === 'wins'
      ? b.wins - a.wins
      : Number(isQualified(b, min)) - Number(isQualified(a, min));
  return (
    first ||
    winRate(b) - winRate(a) ||
    pointDiff(b) - pointDiff(a) ||
    b.pointsFor - a.pointsFor
  );
}

/** Ranks players by standing; a true tie is listed by name. */
export function rankPlayers(players, options) {
  return [...players].sort((a, b) => compareStanding(a, b, options) || a.name.localeCompare(b.name));
}

/** How many places get a medal. */
export const PODIUM_PLACES = 3;

/**
 * The medal places of a ranked list: `{ player, place }` for everyone whose
 * place is 0 (gold), 1 (silver) or 2 (bronze). Players in a true tie share a
 * place, and the next group takes the next medal, so there are always at
 * most three medals: a tie for 1st gives places 0, 0, 1, 2. Players who
 * haven't played yet (listed last) get no medal.
 */
export function podiumPlaces(ranked, options) {
  const spots = [];
  for (let i = 0; i < ranked.length; i += 1) {
    if (gamesOf(ranked[i]) === 0) break;
    const sameAsAbove = i > 0 && compareStanding(ranked[i - 1], ranked[i], options) === 0;
    const place = i === 0 ? 0 : sameAsAbove ? spots[i - 1].place : spots[i - 1].place + 1;
    if (place >= PODIUM_PLACES) break;
    spots.push({ player: ranked[i], place });
  }
  return spots;
}

/**
 * Splits players into those ranked and those left out of the rankings
 * (`excludedIds`, e.g. Team-up players), who are listed by name. Ranked by
 * `ranking` ({ rule, minGames }, see rankingOf); `min` is the games needed to
 * rank by win %, worked out from the ranked players only.
 *
 * Returns `{ ranked, excluded, min, options }`; pass `options` on to
 * podiumPlaces so ties are judged the same way.
 */
export function standings(players, excludedIds = new Set(), ranking = {}) {
  const { rule = 'percent', minGames = MIN_RANKED_GAMES } = ranking;
  const included = players.filter((p) => !excludedIds.has(p.id));
  const options = { rule, min: minGamesFor(included, minGames) };
  return {
    ranked: rankPlayers(included, options),
    excluded: players
      .filter((p) => excludedIds.has(p.id))
      .sort((a, b) => a.name.localeCompare(b.name)),
    min: options.min,
    options,
  };
}

// Medals shown left to right: silver, gold in the middle, bronze.
const SHOWN_ORDER = [1, 0, 2];

/**
 * The podium's medals in the order shown, each with everyone who shares it:
 * `{ place, players }`.
 */
export const podiumGroups = (spots) =>
  SHOWN_ORDER.map((place) => ({
    place,
    players: spots.filter((s) => s.place === place).map((s) => s.player),
  })).filter((group) => group.players.length > 0);

/** "Ana & Ben" for players sharing a medal. */
export const joinNames = (players) => players.map((p) => p.name).join(' & ');

/** The leaderboard's note on how it's ranked, with the minimum games in use. */
export function rankingCaption({ rule = 'percent', minGames = MIN_RANKED_GAMES } = {}, min = MIN_RANKED_GAMES) {
  if (rule === 'wins') return 'Ranked by wins, then win %, point difference and points scored.';
  const auto = minGames === 'auto' ? ` (${AUTO_GAP} fewer than the most played)` : '';
  return `Ranked by win %, then point difference and points scored. Players need ${min} ${
    min === 1 ? 'game' : 'games'
  }${auto} to rank above the rest.`;
}

/** Whether a player is tagged "<N games": ranked by win % without enough games. */
export const needsGames = (player, { rule = 'percent', min = MIN_RANKED_GAMES } = {}) =>
  rule === 'percent' && gamesOf(player) > 0 && !isQualified(player, min);
