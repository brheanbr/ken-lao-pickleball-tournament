import { SKILL_LEVELS } from '../src/constants/skillLevels.js';
import { GENDERS, MAX_NICKNAME, MEMBER_TYPES } from '../src/constants/members.js';

/**
 * The roster of members and guests the admin keeps (for overall rankings
 * later). Pure, like events.js; the protocol applies these rules and the
 * Durable Object stores the list. Only admins ever see it.
 *
 * People are known by their nickname, which is unique on the roster and is
 * what they type to register for an event (see the protocol's register).
 *
 * Each person: { id, name, gender, skill, type: member | guest, active,
 * createdAt, updatedAt }. Members are never deleted (inactive ones stay on the
 * list); guests can be deleted by an admin.
 */

const sameName = (a, b) => a.toLowerCase() === b.toLowerCase();

/** The person on the roster with this nickname, whatever its case. */
export const findByName = (members, name) => members.find((m) => sameName(m.name, name));

/** Checks and tidies a person's details; `exceptId` is the person being edited. */
export function validatePerson(details, members, exceptId = null) {
  const name = String(details?.name ?? '').trim().replace(/\s+/g, ' ');
  const gender = details?.gender;
  const skill = details?.skill;

  if (!name) return { error: 'Enter a nickname.' };
  if (name.length > MAX_NICKNAME) {
    return { error: `Keep the nickname under ${MAX_NICKNAME} characters.` };
  }
  if (!GENDERS.includes(gender)) return { error: 'Choose a gender.' };
  if (!SKILL_LEVELS.includes(skill)) return { error: 'Choose a skill level.' };
  const taken = members.find((m) => m.id !== exceptId && sameName(m.name, name));
  if (taken) {
    return { error: `“${taken.name}” is already on the list as a ${taken.type}.` };
  }
  return { details: { name, gender, skill } };
}

/**
 * Keeps each linked player's Member / Guest badge in step with the list
 * after someone is moved between the two. Returns the same state if nothing
 * changed.
 */
export function syncPlayerTypes(state, members) {
  const types = new Map(members.map((m) => [m.id, m.type]));
  let changed = false;
  const players = {};
  for (const [id, player] of Object.entries(state.players)) {
    const type = types.get(player.memberId);
    if (type && type !== player.memberType) {
      players[id] = { ...player, memberType: type };
      changed = true;
    } else {
      players[id] = player;
    }
  }
  return changed ? { ...state, players } : state;
}

/**
 * Removes a guest from the list for good. Members can't be deleted (mark them
 * inactive instead). Players already linked to them in events keep their
 * results; they're just no longer linked to anyone on the list.
 */
export function deletePerson(members, id) {
  const person = members.find((m) => m.id === id);
  if (!person) return { error: "That person isn't on the list." };
  if (person.type !== 'guest') return { error: 'Only guests can be deleted. Mark a member inactive instead.' };
  return { members: members.filter((m) => m.id !== id) };
}

export function addPerson(members, details, type, { id, now }) {
  if (!MEMBER_TYPES.includes(type)) return { error: 'Add them as a member or a guest.' };
  const valid = validatePerson(details, members);
  if (valid.error) return valid;
  const when = new Date(now).toISOString();
  const person = { id, ...valid.details, type, active: true, createdAt: when, updatedAt: when };
  return { members: [...members, person], person };
}

/**
 * Edits a person: their details, member or guest (`type`), and `active`.
 * Anything else in `changes` is ignored.
 */
export function updatePerson(members, id, changes, now) {
  const person = members.find((m) => m.id === id);
  if (!person) return { error: "That person isn't on the list." };

  const next = { ...person };
  if (changes?.name !== undefined || changes?.gender !== undefined || changes?.skill !== undefined) {
    const valid = validatePerson({ ...person, ...changes }, members, id);
    if (valid.error) return valid;
    Object.assign(next, valid.details);
  }
  if (changes?.type !== undefined) {
    if (!MEMBER_TYPES.includes(changes.type)) return { error: 'Choose member or guest.' };
    next.type = changes.type;
  }
  if (changes?.active !== undefined) next.active = Boolean(changes.active);

  next.updatedAt = new Date(now).toISOString();
  return { members: members.map((m) => (m.id === id ? next : m)) };
}
