import { useState } from 'react';
import Court from './Court';
import CourtForm from './CourtForm';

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
  onRename,
}) {
  const [adding, setAdding] = useState(false);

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
          courts={courts}
          onRename={canEdit && onRename ? (name) => onRename(court.id, name) : null}
        />
      ))}
      {canEdit && (
        <button className="add-court" onClick={() => setAdding(true)}>
          + Add Court
        </button>
      )}
      {adding && (
        <CourtForm
          courts={courts}
          onSave={(name) => {
            onAdd(name);
            setAdding(false);
          }}
          onCancel={() => setAdding(false)}
        />
      )}
    </div>
  );
}
