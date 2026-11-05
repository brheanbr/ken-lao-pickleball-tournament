export function pointDiff(player) {
  return player.pointsFor - player.pointsAgainst;
}

export function winRate(player) {
  const games = player.wins + player.losses;
  return games === 0 ? 0 : player.wins / games;
}

/** Games a player needs before they rank above those who've played less. */
export const MIN_RANKED_GAMES = 3;

export const isQualified = (player) => player.wins + player.losses >= MIN_RANKED_GAMES;

/**
 * Compares two players on everything that decides a standing: qualified
 * (enough games) first, then win %, point differential and points scored.
 * 0 means a true tie.
 */
export function compareStanding(a, b) {
  return (
    Number(isQualified(b)) - Number(isQualified(a)) ||
    winRate(b) - winRate(a) ||
    pointDiff(b) - pointDiff(a) ||
    b.pointsFor - a.pointsFor
  );
}

/** Ranks players by standing; a true tie is listed by name. */
export function rankPlayers(players) {
  return [...players].sort((a, b) => compareStanding(a, b) || a.name.localeCompare(b.name));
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
export function podiumPlaces(ranked) {
  const spots = [];
  for (let i = 0; i < ranked.length; i += 1) {
    if (ranked[i].wins + ranked[i].losses === 0) break;
    const sameAsAbove = i > 0 && compareStanding(ranked[i - 1], ranked[i]) === 0;
    const place = i === 0 ? 0 : sameAsAbove ? spots[i - 1].place : spots[i - 1].place + 1;
    if (place >= PODIUM_PLACES) break;
    spots.push({ player: ranked[i], place });
  }
  return spots;
}

/**
 * Splits players into those ranked and those left out of the rankings
 * (`excludedIds`, e.g. Team-up players), who are listed by name.
 */
export function standings(players, excludedIds = new Set()) {
  return {
    ranked: rankPlayers(players.filter((p) => !excludedIds.has(p.id))),
    excluded: players
      .filter((p) => excludedIds.has(p.id))
      .sort((a, b) => a.name.localeCompare(b.name)),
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
