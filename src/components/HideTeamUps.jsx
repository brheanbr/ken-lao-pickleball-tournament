/**
 * The organizer's switch that leaves Team-up players out of the rankings
 * (`onChange` set), or, for everyone else, a chip saying it's on.
 */
export default function HideTeamUps({ on, onChange }) {
  if (!onChange) return on ? <span className="team-ups-chip">Team-ups not ranked</span> : null;
  return (
    <label className="auto-start hide-team-ups" title="Leave players who played as a Team-up out of the rankings">
      <span>Hide Team-ups</span>
      <span className="switch">
        <input
          type="checkbox"
          role="switch"
          checked={Boolean(on)}
          onChange={(e) => onChange(e.target.checked)}
          aria-label="Hide Team-up players from the rankings"
        />
        <span className="switch-track" aria-hidden="true" />
      </span>
    </label>
  );
}
