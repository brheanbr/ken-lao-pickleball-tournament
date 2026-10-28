import Court from './Court';

export default function CourtList({
  courts,
  players,
  queuedPlayers,
  partners,
  canEdit,
  onStart,
  onFinish,
  onChangeMatchup,
  onRemove,
  onAdd,
}) {
  return (
    <div className="court-list">
      {courts.map((court) => (
        <Court
          key={court.id}
          court={court}
          players={court.playerIds?.map((id) => players[id])}
          queuedPlayers={queuedPlayers}
          partners={partners}
          canEdit={canEdit}
          onStart={() => onStart(court.id)}
          onFinish={(scores) => onFinish(court.id, scores)}
          onChangeMatchup={(playerIds) => onChangeMatchup(court.id, playerIds)}
          onRemove={() => onRemove(court.id)}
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
