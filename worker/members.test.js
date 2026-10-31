import { describe, it, expect } from 'vitest';
import { addPerson, deletePerson, syncPlayerTypes, updatePerson, validatePerson } from './members.js';

const NOW = Date.parse('2026-10-30T10:00:00Z');
const ANA = { name: 'Ana Reyes', gender: 'Female', skill: 'Advanced' };

const add = (members, details, type, id) => addPerson(members, details, type, { id, now: NOW });

describe('validatePerson', () => {
  it('needs a nickname, a gender and a skill level', () => {
    expect(validatePerson({ ...ANA, name: '  ' }, []).error).toMatch(/nickname/);
    expect(validatePerson({ ...ANA, name: 'x'.repeat(25) }, []).error).toMatch(/under 24/);
    expect(validatePerson({ ...ANA, gender: 'Unknown' }, []).error).toMatch(/gender/);
    expect(validatePerson({ ...ANA, skill: 'Pro' }, []).error).toMatch(/skill/);
  });

  it('tidies spaces in the name', () => {
    expect(validatePerson({ ...ANA, name: '  Ana   Reyes ' }, []).details.name).toBe('Ana Reyes');
  });
});

describe('roster', () => {
  it('adds members and guests, active', () => {
    let { members } = add([], ANA, 'member', 'a');
    members = add(members, { name: 'Bo Cruz', gender: 'Male', skill: 'Beginner' }, 'guest', 'b').members;
    expect(members).toEqual([
      { id: 'a', ...ANA, type: 'member', active: true, createdAt: '2026-10-30T10:00:00.000Z', updatedAt: '2026-10-30T10:00:00.000Z' },
      expect.objectContaining({ id: 'b', name: 'Bo Cruz', type: 'guest', active: true }),
    ]);
    expect(add(members, { ...ANA, name: 'C' }, 'vip', 'c').error).toBeTruthy();
  });

  it('turns away a name already on the list, whatever its case', () => {
    const { members } = add([], ANA, 'member', 'a');
    expect(add(members, { ...ANA, name: 'ana reyes' }, 'guest', 'b').error).toMatch(
      /“Ana Reyes” is already on the list as a member/
    );
  });

  it('edits details, keeping their own name allowed', () => {
    const { members } = add([], ANA, 'member', 'a');
    const edited = updatePerson(members, 'a', { name: 'ANA REYES', skill: 'Intermediate' }, NOW + 1000);
    expect(edited.members[0]).toMatchObject({
      name: 'ANA REYES',
      gender: 'Female',
      skill: 'Intermediate',
      updatedAt: new Date(NOW + 1000).toISOString(),
    });
    expect(updatePerson(members, 'a', { gender: 'Nope' }, NOW).error).toMatch(/gender/);
    expect(updatePerson(members, 'zzz', { skill: 'Beginner' }, NOW).error).toBeTruthy();
  });

  it('makes a guest a member and back, and marks people inactive', () => {
    let { members } = add([], ANA, 'guest', 'a');
    members = updatePerson(members, 'a', { type: 'member' }, NOW).members;
    expect(members[0].type).toBe('member');
    members = updatePerson(members, 'a', { active: false }, NOW).members;
    expect(members[0]).toMatchObject({ type: 'member', active: false, name: 'Ana Reyes' });
    members = updatePerson(members, 'a', { active: true, type: 'guest' }, NOW).members;
    expect(members[0]).toMatchObject({ type: 'guest', active: true });
    expect(updatePerson(members, 'a', { type: 'vip' }, NOW).error).toBeTruthy();
  });

  it('ignores fields it does not know', () => {
    const { members } = add([], ANA, 'member', 'a');
    const next = updatePerson(members, 'a', { id: 'hacked', createdAt: 'x' }, NOW).members[0];
    expect(next.id).toBe('a');
    expect(next.createdAt).toBe(members[0].createdAt);
  });
});

describe('syncPlayerTypes', () => {
  it('updates linked players whose member or guest status changed', () => {
    const state = {
      players: {
        1: { id: '1', name: 'Ana', memberId: 'a', memberType: 'guest' },
        2: { id: '2', name: 'Old', skill: 'Beginner' },
      },
    };
    const members = [{ id: 'a', name: 'Ana', type: 'member' }];
    const synced = syncPlayerTypes(state, members);
    expect(synced.players['1'].memberType).toBe('member');
    expect(synced.players['2']).toBe(state.players['2']);
    expect(syncPlayerTypes(synced, members)).toBe(synced);
  });
});

describe('deletePerson', () => {
  it('deletes guests only', () => {
    let { members } = add([], ANA, 'member', 'a');
    members = add(members, { ...ANA, name: 'Bo' }, 'guest', 'b').members;
    expect(deletePerson(members, 'a').error).toMatch(/Only guests/);
    expect(deletePerson(members, 'b').members.map((m) => m.id)).toEqual(['a']);
    expect(deletePerson(members, 'zzz').error).toBeTruthy();
  });
});
