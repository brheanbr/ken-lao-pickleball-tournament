import Court from './Court';

export default function CourtList({
  courts,
  players,
  queuedPlayers,
  partners,
  waitingForStart,
  closed = false,
  canEdit,
  onStart,
  onFinish,
  onChangeMatchup,
  onRemove,
  onStop,
  onAdd,
}) {
  if (courts.length === 0 && !canEdit) {
    return <p className="empty">No courts set up yet.</p>;
  }

  return (
    <div className="court-list">
      {courts.map((court) => (
        <Court
          key={court.id}
          court={court}
          players={court.playerIds?.map((id) => players[id])}
          queuedPlayers={queuedPlayers}
          partners={partners}
          waitingForStart={waitingForStart}
          closed={closed}
          canEdit={canEdit}
          onStart={() => onStart(court.id)}
          onFinish={(scores) => onFinish(court.id, scores)}
          onChangeMatchup={(playerIds) => onChangeMatchup(court.id, playerIds)}
          onRemove={() => onRemove(court.id)}
          onStop={onStop ? () => onStop(court.id) : null}
        />
      ))}
      {canEdit && (
        <button className="add-court" onClick={onAdd}>
          + Add Court
        </button>
      )}
    </div>
  );
}
