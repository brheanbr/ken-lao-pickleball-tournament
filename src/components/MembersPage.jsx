import { useState } from 'react';
import { GENDERS, MAX_NICKNAME } from '../constants/members';
import { SKILL_LEVELS } from '../constants/skillLevels';
import { initials } from '../utils/initials';
import Choice from './Choice';
import ConfirmDialog from './ConfirmDialog';
import SkillBadge from './SkillBadge';

const SECTIONS = [
  { type: 'member', title: 'Members', one: 'member' },
  { type: 'guest', title: 'Guests', one: 'guest' },
];

const byName = (a, b) => a.name.localeCompare(b.name);
// Guests who've come to this many events are tagged Regular: worth making
// members (the Dashboard lists them too).
const REGULAR_EVENTS = 3;
const SORTS = [
  ['games', 'Most games'],
  ['name', 'A–Z'],
];
const shortDate = (iso) =>
  new Date(iso).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
const tidy = (name) => name.trim().replace(/\s+/g, ' ');

/**
 * The admin's roster: members and guests, each with a nickname, gender and
 * skill level. Visitors who register with a nickname on the list play as that
 * person; new nicknames join the Guests. People can be edited, moved between guest and member, and
 * marked inactive (kept, but listed under Inactive).
 *
 * `stats` are each person's totals across every event (games, events, last
 * played; see worker/dashboard.js buildMemberStats), or null while loading.
 * Sorted by most games by default, so regular guests stand out; each list
 * scrolls on its own.
 */
export default function MembersPage({ members, stats = null, onAdd, onUpdate, onDelete = () => {} }) {
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('games');
  const [showActive, setShowActive] = useState(true);
  const [form, setForm] = useState(null); // { type } to add, { person } to edit
  const [deleting, setDeleting] = useState(null); // a guest to delete

  const search = query.trim().toLowerCase();
  const gamesOf = (person) => stats?.[person.id]?.games ?? 0;
  const shown = members
    .filter((p) => p.active === showActive && p.name.toLowerCase().includes(search))
    .sort(sort === 'games' ? (a, b) => gamesOf(b) - gamesOf(a) || byName(a, b) : byName);
  const activeCount = members.filter((p) => p.active).length;

  return (
    <div className="members">
      <div className="members-toolbar">
        <input
          type="search"
          className="members-search"
          placeholder="Search by nickname"
          aria-label="Search by nickname"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="segmented" role="group" aria-label="Show">
          <button aria-pressed={showActive} onClick={() => setShowActive(true)}>
            Active <span className="segmented-count">{activeCount}</span>
          </button>
          <button aria-pressed={!showActive} onClick={() => setShowActive(false)}>
            Inactive <span className="segmented-count">{members.length - activeCount}</span>
          </button>
        </div>
        <div className="segmented" role="group" aria-label="Sort by">
          {SORTS.map(([id, label]) => (
            <button key={id} aria-pressed={sort === id} onClick={() => setSort(id)}>
              {label}
            </button>
          ))}
        </div>
      </div>

      {SECTIONS.map(({ type, title, one }) => {
        const people = shown.filter((p) => p.type === type);
        return (
          <section key={type} className="members-section" aria-labelledby={`${type}-heading`}>
            <div className="members-section-head">
              <h2 id={`${type}-heading`}>
                {title} <span className="members-count">{people.length}</span>
              </h2>
              <button className="small" onClick={() => setForm({ type })}>
                + Add {one}
              </button>
            </div>
            {people.length ? (
              // Scrolls on its own; focusable so the keyboard can scroll it too.
              <div className="person-scroll" role="region" aria-label={`All ${title.toLowerCase()}`} tabIndex={0}>
                <ul className="person-list">
                  {people.map((person) => (
                    <PersonRow
                      key={person.id}
                      person={person}
                      stats={stats ? (stats[person.id] ?? NO_GAMES) : null}
                      onEdit={() => setForm({ person })}
                      onUpdate={(changes) => onUpdate(person.id, changes)}
                      onDelete={() => setDeleting(person)}
                    />
                  ))}
                </ul>
              </div>
            ) : (
              <p className="members-empty">
                {search
                  ? `No ${showActive ? 'active' : 'inactive'} ${title.toLowerCase()} match “${query.trim()}”.`
                  : showActive
                    ? `No ${title.toLowerCase()} yet. Add your first ${one}.`
                    : `No inactive ${title.toLowerCase()}.`}
              </p>
            )}
          </section>
        );
      })}

      {form && (
        <PersonForm
          person={form.person}
          type={form.person?.type ?? form.type}
          members={members}
          onSave={(details) => {
            if (form.person) onUpdate(form.person.id, details);
            else onAdd(details, form.type);
            setForm(null);
          }}
          onCancel={() => setForm(null)}
        />
      )}

      {deleting && (
        <DeleteGuest
          guest={deleting}
          onConfirm={() => {
            onDelete(deleting.id);
            setDeleting(null);
          }}
          onCancel={() => setDeleting(null)}
        />
      )}
    </div>
  );
}

/** Deleting can't be undone, so the admin confirms first. */
function DeleteGuest({ guest, onConfirm, onCancel }) {
  return (
    <ConfirmDialog
      title={`Delete ${guest.name}?`}
      confirmLabel="Yes, delete"
      cancelLabel="No"
      danger
      onConfirm={onConfirm}
      onCancel={onCancel}
    >
      <p className="dialog-text">
        {guest.name} is removed from the guest list for good. This can&apos;t be undone.
      </p>
      <p className="dialog-note">
        Their results in past events stay, but are no longer linked to anyone. If they register
        again, they join as a new guest.
      </p>
    </ConfirmDialog>
  );
}

const NO_GAMES = { games: 0, events: 0, wins: 0, losses: 0, lastPlayed: null };

/** "12 games · 4 events", with the record and last played on hover. */
function PlayedLine({ stats }) {
  if (!stats) return <span className="person-played">…</span>;
  if (stats.events === 0) return <span className="person-played">No games yet</span>;
  const plural = (n, one) => `${n} ${n === 1 ? one : `${one}s`}`;
  return (
    <span
      className="person-played"
      title={`${stats.wins}W–${stats.losses}L · last played ${shortDate(stats.lastPlayed)}`}
    >
      <strong>{plural(stats.games, 'game')}</strong> · {plural(stats.events, 'event')}
    </span>
  );
}

function PersonRow({ person, stats, onEdit, onUpdate, onDelete }) {
  const isGuest = person.type === 'guest';
  const regular = isGuest && stats?.events >= REGULAR_EVENTS;
  return (
    <li className={`person-row${person.active ? '' : ' is-inactive'}`}>
      <span className={`person-avatar person-avatar-${person.type}`} aria-hidden="true">
        {initials(person.name)}
      </span>
      <span className="person-main">
        <span className="person-name">
          {person.name}
          {regular && (
            <span className="person-regular" title={`Came to ${REGULAR_EVENTS}+ events: worth making a member`}>
              Regular
            </span>
          )}
        </span>
        <span className="person-meta">
          <span className={`gender-chip gender-${person.gender.toLowerCase()}`}>{person.gender}</span>
          <SkillBadge skill={person.skill} />
          <PlayedLine stats={stats} />
        </span>
      </span>
      <span className="person-actions">
        <button className="ghost small" onClick={onEdit} aria-label={`Edit ${person.name}`}>
          Edit
        </button>
        <button
          className="ghost small"
          onClick={() => onUpdate({ type: isGuest ? 'member' : 'guest' })}
          aria-label={`Make ${person.name} a ${isGuest ? 'member' : 'guest'}`}
        >
          {isGuest ? 'Make member' : 'Make guest'}
        </button>
        {/* Only guests can be deleted; members are marked inactive instead. */}
        {isGuest && (
          <button className="ghost small person-delete" onClick={onDelete} aria-label={`Delete ${person.name}`}>
            Delete
          </button>
        )}
        <label className="switch" title={person.active ? 'Active' : 'Inactive'}>
          <input
            type="checkbox"
            role="switch"
            checked={person.active}
            onChange={() => onUpdate({ active: !person.active })}
            aria-label={`${person.name} active`}
          />
          <span className="switch-track" aria-hidden="true" />
        </label>
      </span>
    </li>
  );
}

/** Adds a member or guest, or edits someone when `person` is given. */
function PersonForm({ person, type, members, onSave, onCancel }) {
  const [details, setDetails] = useState(() => ({
    name: person?.name ?? '',
    gender: person?.gender ?? '',
    skill: person?.skill ?? 'Intermediate',
  }));
  const [touched, setTouched] = useState(false);

  const name = tidy(details.name);
  const taken = members.find(
    (m) => m.id !== person?.id && m.name.toLowerCase() === name.toLowerCase()
  );
  const problem = !name
    ? 'Enter a nickname.'
    : taken
      ? `“${taken.name}” is already on the list as a ${taken.type}.`
      : !details.gender
        ? 'Choose a gender.'
        : null;

  function handleSubmit(e) {
    e?.preventDefault();
    setTouched(true);
    if (!problem) onSave({ ...details, name });
  }

  const choose = (field, value) => setDetails((prev) => ({ ...prev, [field]: value }));

  return (
    <ConfirmDialog
      title={person ? `Edit ${person.name}` : `Add a ${type}`}
      confirmLabel={person ? 'Save' : `Add ${type}`}
      focusConfirm={false}
      onConfirm={handleSubmit}
      onCancel={onCancel}
    >
      <form className="event-form person-form" onSubmit={handleSubmit}>
        <label>
          Nickname
          <input
            value={details.name}
            onChange={(e) => choose('name', e.target.value)}
            maxLength={MAX_NICKNAME}
            autoComplete="off"
            autoFocus
          />
        </label>
        <Choice label="Gender" options={GENDERS} value={details.gender} onChange={(v) => choose('gender', v)} />
        <Choice label="Skill level" options={SKILL_LEVELS} value={details.skill} onChange={(v) => choose('skill', v)} />
        {touched && problem && <p className="hint">{problem}</p>}
        {/* Lets Enter submit from the name field. */}
        <button type="submit" hidden />
      </form>
    </ConfirmDialog>
  );
}
