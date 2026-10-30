import { describe, it, expect } from 'vitest';
import { matchPeople } from './nicknames';

const people = ['Ana Reyes', 'Andy', 'Bo Cruz', 'Joanna', 'Dana Anders'].map((name, i) => ({ id: String(i), name }));
const names = (list) => list.map((p) => p.name);

describe('matchPeople', () => {
  it('matches the start of the nickname or of any word, whole-nickname matches first', () => {
    expect(names(matchPeople(people, 'an'))).toEqual(['Ana Reyes', 'Andy', 'Dana Anders']);
    expect(names(matchPeople(people, 'CRU'))).toEqual(['Bo Cruz']);
    expect(matchPeople(people, 'oanna')).toEqual([]);
  });

  it('leaves out excluded nicknames, keeps to the limit, and needs something typed', () => {
    expect(names(matchPeople(people, 'an', { exclude: ['andy'] }))).toEqual(['Ana Reyes', 'Dana Anders']);
    expect(matchPeople(people, 'a', { limit: 2 })).toHaveLength(2);
    expect(matchPeople(people, '   ')).toEqual([]);
  });
});
