/** A result is valid when both scores are whole, non-negative and not tied. */
export function isValidResult(scoreA, scoreB) {
  return (
    Number.isInteger(scoreA) &&
    Number.isInteger(scoreB) &&
    scoreA >= 0 &&
    scoreB >= 0 &&
    scoreA !== scoreB
  );
}
