const LABELS = { member: 'Member', guest: 'Guest' };

/** A small Member or Guest tag; nothing for players not on the list. */
export default function MemberBadge({ type }) {
  if (!LABELS[type]) return null;
  return <span className={`member-badge member-badge-${type}`}>{LABELS[type]}</span>;
}
