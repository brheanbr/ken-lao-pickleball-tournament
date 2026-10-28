export function pointDiff(player) {
  return player.pointsFor - player.pointsAgainst;
}

export function winRate(player) {
  const games = player.wins + player.losses;
  return games === 0 ? 0 : player.wins / games;
}

/** Ranks players by wins, then point differential, then name. */
export function rankPlayers(players) {
  return [...players].sort(
    (a, b) =>
      b.wins - a.wins ||
      pointDiff(b) - pointDiff(a) ||
      a.name.localeCompare(b.name)
  );
}
