import { useState } from 'react';
import { createPortal } from 'react-dom';
import { matchPeople } from '../utils/nicknames';
import ConfirmDialog from './ConfirmDialog';
import MemberBadge from './MemberBadge';

// Enough search results to find someone without a long list.
const SEARCH_LIMIT = 8;

/**
 * The owner's floating "My list" button, shown only to the owner on an event
 * that isn't over. It opens their private list of people from Members &
 * Guests (`ownerIds`, in their order): tick several and register them all at
 * once (`onRegister(ids)`). In Edit list they add and remove people
 * (`onChangeList(ids)`), which is saved straight away.
 *
 * `players` are everyone in the event (not removed), to mark who's already in;
 * `capacity` and `taking` (players taking part) say how many spots are left.
 */
export default function OwnerQuickAdd({ members, ownerIds, players, capacity, taking, onRegister, onChangeList }) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <>
      {createPortal(
        <button className="owner-fab" onClick={() => setIsOpen(true)} aria-label="My list">
          <span aria-hidden="true">★</span>
          <span className="owner-fab-label">My list</span>
        </button>,
        document.body
      )}
      {isOpen && (
        <OwnerListDialog
          members={members}
          ownerIds={ownerIds}
          players={players}
          spotsLeft={Math.max(0, capacity - taking)}
          onRegister={(ids) => {
            onRegister(ids);
            setIsOpen(false);
          }}
          onChangeList={onChangeList}
          onClose={() => setIsOpen(false)}
        />
      )}
    </>
  );
}

function OwnerListDialog({ members, ownerIds, players, spotsLeft, onRegister, onChangeList, onClose }) {
  const [picked, setPicked] = useState([]);
  const [editing, setEditing] = useState(false);
  const [query, setQuery] = useState('');

  const byId = new Map(members.map((m) => [m.id, m]));
  const list = ownerIds.map((id) => byId.get(id)).filter(Boolean);
  const inEvent = new Set(players.flatMap((p) => [p.memberId, p.name.toLowerCase()]));
  const isIn = (person) => inEvent.has(person.id) || inEvent.has(person.name.toLowerCase());
  const available = list.filter((p) => !isIn(p));
  // Registered in list order, whatever order they were ticked in.
  const chosen = list.filter((p) => picked.includes(p.id) && !isIn(p));
  const toWaitlist = Math.max(0, chosen.length - spotsLeft);
  const allPicked = available.length > 0 && available.every((p) => picked.includes(p.id));

  const toggle = (id) =>
    setPicked((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  const results = matchPeople(members, query, {
    exclude: list.map((p) => p.name),
    limit: SEARCH_LIMIT,
  });

  if (editing) {
    return (
      <ConfirmDialog
        title="Edit my list"
        confirmLabel="Done"
        cancelLabel={null}
        focusConfirm={false}
        onConfirm={() => setEditing(false)}
        onCancel={onClose}
      >
        <p className="dialog-note">Only you can see this list. Changes are saved straight away.</p>
        <input
          type="search"
          className="list-search"
          placeholder="Search Members & Guests"
          aria-label="Search Members & Guests"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          autoFocus
        />
        {query.trim() && (
          <ul className="owner-list owner-results" aria-label="Search results">
            {results.length ? (
              results.map((person) => (
                <li key={person.id}>
                  <PersonLine person={person} />
                  <button
                    className="text-button back-in"
                    onClick={() => onChangeList([...ownerIds, person.id])}
                    aria-label={`Add ${person.name} to my list`}
                  >
                    Add
                  </button>
                </li>
              ))
            ) : (
              <li className="empty">No one matches “{query.trim()}”.</li>
            )}
          </ul>
        )}
        <h3 className="owner-list-heading">
          My list <span className="count">{list.length}</span>
        </h3>
        {list.length ? (
          <ul className="owner-list" aria-label="My list">
            {list.map((person) => (
              <li key={person.id}>
                <PersonLine person={person} />
                <button
                  className="text-button danger"
                  onClick={() => onChangeList(ownerIds.filter((id) => id !== person.id))}
                  aria-label={`Remove ${person.name} from my list`}
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="empty">Search above to add people.</p>
        )}
      </ConfirmDialog>
    );
  }

  return (
    <ConfirmDialog
      title="Register from my list"
      confirmLabel={chosen.length ? `Register ${chosen.length}` : 'Register'}
      confirmDisabled={chosen.length === 0}
      focusConfirm={false}
      onConfirm={() => onRegister(chosen.map((p) => p.id))}
      onCancel={onClose}
    >
      <div className="owner-list-tools">
        {available.length > 0 && (
          <label className="owner-select-all">
            <input
              type="checkbox"
              checked={allPicked}
              onChange={() => setPicked(allPicked ? [] : available.map((p) => p.id))}
            />
            Select all
          </label>
        )}
        <button className="text-button" onClick={() => setEditing(true)}>
          Edit list
        </button>
      </div>

      {list.length ? (
        <ul className="owner-list" aria-label="My list">
          {list.map((person) => {
            const already = isIn(person);
            return (
              <li key={person.id} className={already ? 'is-in' : undefined}>
                <label className="owner-pick">
                  <input
                    type="checkbox"
                    checked={!already && picked.includes(person.id)}
                    disabled={already}
                    onChange={() => toggle(person.id)}
                    aria-label={`Register ${person.name}`}
                  />
                  <PersonLine person={person} />
                </label>
                {already && <span className="owner-already">Already in</span>}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="empty">Your list is empty. Add people from Members &amp; Guests with Edit list.</p>
      )}

      {chosen.length > 0 && (
        <p className={toWaitlist ? 'owner-summary owner-summary-wait' : 'owner-summary'}>
          {chosen.length} selected · {spotsLeft} {spotsLeft === 1 ? 'spot' : 'spots'} left
          {toWaitlist === 1 && ': 1 will join the waitlist'}
          {toWaitlist > 1 && `: the last ${toWaitlist} will join the waitlist`}. They start On Hold.
        </p>
      )}
    </ConfirmDialog>
  );
}

function PersonLine({ person }) {
  return (
    <span className="owner-person">
      <span className="owner-name">{person.name}</span>
      <MemberBadge type={person.type} />
      <span className="owner-skill">{person.skill}</span>
    </span>
  );
}
