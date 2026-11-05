import { useState } from 'react';
import ConfirmDialog from './ConfirmDialog';
import { PlayerInfo } from './PlayerQueue';
import { optionLabel } from './PlayerName';

const noPartner = () => null;

/**
 * Players taking a break, and everyone who has just signed up or been added:
 * they start here. They keep their records but aren't matched until they're
 * put in the queue (one by one, or all with `onReturnAll`). Two of them can be
 * teamed up here to play as fixed partners for the rest of the session.
 */
export default function OnHoldList({
  players,
  partnerOf = noPartner,
  onReturn,
  onReturnAll = null,
  onTeamUp,
  onCancelTeamUp,
  onSetSkill,
}) {
  const [isTeamingUp, setIsTeamingUp] = useState(false);
  const [search, setSearch] = useState('');
  const available = players.filter((p) => !partnerOf(p.id));
  const query = search.trim().toLowerCase();
  const shown = query
    ? players.filter((p) => p.name.toLowerCase().includes(query))
    : players;

  return (
    <>
      {onReturn && (
        <p className="hold-note">
          New sign-ups and players you add start here. Tap <strong>Back in</strong> when they
          arrive to put them in the queue.
        </p>
      )}
      {(onTeamUp || players.length > 0) && (
        <div className="list-toolbar">
          {players.length > 0 && (
            <input
              type="search"
              className="list-search"
              placeholder="Search by name"
              aria-label="Search players on hold"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          )}
          {onReturnAll && players.length > 1 && (
            <button className="ghost small back-in-all" onClick={onReturnAll}>
              All back in
            </button>
          )}
          {onTeamUp && (
            <button
              className="ghost small"
              onClick={() => setIsTeamingUp(true)}
              disabled={available.length < 2}
              title={available.length < 2 ? 'Put two players on hold to team them up' : undefined}
            >
              🤝 Team up
            </button>
          )}
        </div>
      )}

      {players.length === 0 && <p className="empty">No players on hold.</p>}
      {players.length > 0 && shown.length === 0 && (
        <p className="empty">No one on hold matches “{search.trim()}”.</p>
      )}
      {shown.length > 0 && (
        <ul className="player-queue on-hold">
          {shown.map((player) => {
            const partner = partnerOf(player.id);
            return (
              <li key={player.id} className={partner ? 'teamed' : undefined}>
                <PlayerInfo player={player} partner={partner} onSetSkill={onSetSkill} />
                {(onReturn || onCancelTeamUp) && (
                  <span className="queue-actions">
                    {onReturn && (
                      <button
                        className="text-button back-in"
                        onClick={() => onReturn(player.id)}
                        aria-label={
                          partner
                            ? `Put ${player.name} and ${partner.name} back in the queue`
                            : `Put ${player.name} back in the queue`
                        }
                      >
                        Back in
                      </button>
                    )}
                    {partner && onCancelTeamUp && (
                      <button
                        className="text-button danger"
                        onClick={() => onCancelTeamUp(player.id)}
                        aria-label={`Cancel ${player.name} and ${partner.name}'s Team-up`}
                      >
                        Cancel team-up
                      </button>
                    )}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {isTeamingUp && (
        <TeamUpDialog
          players={available}
          onConfirm={(ids) => {
            onTeamUp(ids);
            setIsTeamingUp(false);
          }}
          onCancel={() => setIsTeamingUp(false)}
        />
      )}
    </>
  );
}

function TeamUpDialog({ players, onConfirm, onCancel }) {
  const [picks, setPicks] = useState(['', '']);
  const canTeamUp = picks[0] && picks[1] && picks[0] !== picks[1];

  function setPick(index, id) {
    setPicks((prev) => prev.map((p, i) => (i === index ? id : p)));
  }

  function handleSubmit(event) {
    event?.preventDefault();
    if (canTeamUp) onConfirm(picks);
  }

  return (
    <ConfirmDialog
      title="Team up two players"
      confirmLabel="Team up"
      confirmDisabled={!canTeamUp}
      focusConfirm={false}
      onConfirm={handleSubmit}
      onCancel={onCancel}
    >
      <form className="organizer-form" onSubmit={handleSubmit}>
        <p className="dialog-note">
          They&apos;ll play as partners for the rest of the session and join the end of Up Next
          together. Their own records still count as usual.
        </p>
        {[0, 1].map((index) => (
          <select
            key={index}
            aria-label={`Player ${index + 1}`}
            value={picks[index]}
            onChange={(e) => setPick(index, e.target.value)}
            autoFocus={index === 0}
          >
            <option value="">{`Player ${index + 1}…`}</option>
            {players.map((p) => (
              <option key={p.id} value={p.id}>
                {optionLabel(p)}
              </option>
            ))}
          </select>
        ))}
        {picks[0] && picks[0] === picks[1] && <p className="hint">Pick two different players.</p>}
      </form>
    </ConfirmDialog>
  );
}
