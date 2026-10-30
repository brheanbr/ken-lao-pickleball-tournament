import { Fragment } from 'react';
import MemberBadge from './MemberBadge';

export const isGuest = (player) => player?.memberType === 'guest';

/** A player's name, tagged Guest when they're a guest on the members list. */
export default function PlayerName({ name, guest = false }) {
  if (!guest) return name;
  return (
    <span className="player-label">
      {name}
      {guest && <MemberBadge type="guest" />}
    </span>
  );
}

/**
 * A side's names joined with "&", each guest tagged. A `prefix` (like the
 * winner's star) is kept on the same line as the first name.
 */
export function TeamNames({ team, prefix = null }) {
  return team.map((player, i) => (
    <Fragment key={player.id ?? player.name}>
      {i > 0 && ' & '}
      {i === 0 && prefix ? (
        <span className="player-label">
          {prefix}
          <PlayerName name={player.name} guest={isGuest(player)} />
        </span>
      ) : (
        <PlayerName name={player.name} guest={isGuest(player)} />
      )}
    </Fragment>
  ));
}

/** The text of an option in a player picker, where tags can't go. */
export const optionLabel = (player) =>
  `${player.name}${isGuest(player) ? ' (Guest)' : ''} · ${player.skill}`;
