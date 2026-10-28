export default function Header({
  playerCount,
  activeCourts,
  totalCourts,
  matchesPlayed,
  onReset,
}) {
  return (
    <header className="header">
      <div className="header-brand">
        <img
          src="/skibidinks-logo.jpg"
          alt="SKIBIDINKS Pickleball logo"
          className="header-logo"
        />
        <div className="header-title">
          <p className="eyebrow">Live Event</p>
          <h1>
            SKIBIDINKS <span className="accent">Pickleball</span>
          </h1>
        </div>
      </div>

      <div className="header-stats">
        <Stat label="Players" value={playerCount} />
        <Stat label="Courts in play" value={`${activeCourts}/${totalCourts}`} />
        <Stat label="Matches played" value={matchesPlayed} />
        <button className="ghost" onClick={onReset}>
          Reset Event
        </button>
      </div>
    </header>
  );
}

function Stat({ label, value }) {
  return (
    <div className="stat">
      <span className="stat-value">{value}</span>
      <span className="stat-label">{label}</span>
    </div>
  );
}
