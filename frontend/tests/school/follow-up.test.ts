import { describe, expect, it, vi } from 'vitest';
import { membersOf } from '../../server/utils/exclusive';

// Nitro gives this one without an import.
vi.stubGlobal('membersOf', membersOf);
const { coursesAfter, pickSuggestions } = await import('../../server/utils/follow-up');

describe('coursesAfter', () => {
  const path = { courses: ['a', 'b', 'c'], final_project: 'z' };

  it('follows the order of the path, the final project last', () => {
    expect(coursesAfter(path, 'a')).toEqual(['b', 'c', 'z']);
    expect(coursesAfter(path, 'c')).toEqual(['z']);
  });

  it('has nothing after the end, nor for a course of elsewhere', () => {
    expect(coursesAfter(path, 'z')).toEqual([]);
    expect(coursesAfter({ courses: ['a'], final_project: '' }, 'a')).toEqual([]);
    expect(coursesAfter(path, 'x')).toEqual([]);
  });
});

describe('pickSuggestions', () => {
  const course = (id: string, ...themes: string[]) => ({ id, themes });
  const ids = (list: { id: string }[]) => list.map(one => one.id);

  it('gives three at most, the closest first', () => {
    const all = [course('a', 'led'), course('b', 'led', 'sound'), course('c', 'led'), course('d', 'led')];
    expect(ids(pickSuggestions(all, ['led', 'sound'], new Set()))).toEqual(['b', 'a', 'c']);
  });

  it('leaves the completed ones for last', () => {
    const all = [course('a', 'led'), course('b', 'led'), course('c', 'led'), course('d', 'led')];
    expect(ids(pickSuggestions(all, ['led'], new Set(['a', 'b'])))).toEqual(['c', 'd', 'a']);
  });
});
