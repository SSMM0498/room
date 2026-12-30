import { describe, expect, it } from 'vitest';
import { resumeSteps } from '../../server/utils/resume';

const open = (id: string) => ({ id, completed: false });
const done = (id: string) => ({ id, completed: true });
const path = (id: string, courses: string[], next: string | null) => ({ id, courses, next });
const ids = (...args: Parameters<typeof resumeSteps>) => resumeSteps(...args).map(step => step.course);

describe('what a learner goes on with', () => {
  it('gives the courses started, the last one first, with their path', () => {
    expect(resumeSteps([open('b'), open('x')], [path('p', ['a', 'b'], 'a')])).toEqual([{ course: 'b', path: 'p' }, { course: 'x', path: null }]);
  });

  it('gives the next course of the path after a completed one, before older courses', () => {
    expect(resumeSteps([done('a'), open('x')], [path('p', ['a', 'b'], 'b')])).toEqual([{ course: 'b', path: 'p' }, { course: 'x', path: null }]);
  });

  it('does not add a next course while another one of the path is in progress', () => {
    expect(ids([open('c'), done('a')], [path('p', ['a', 'b', 'c'], 'b')])).toEqual(['c']);
    expect(ids([done('a'), open('b')], [path('p', ['a', 'b'], 'b')])).toEqual(['b']);
  });

  it('names once a course that two paths hold, and nothing at the end of a path', () => {
    expect(ids([done('a')], [path('p', ['a', 'b'], 'b'), path('q', ['a', 'b'], 'b')])).toEqual(['b']);
    expect(ids([done('a')], [path('p', ['a'], null)])).toEqual([]);
    expect(ids([], [])).toEqual([]);
  });
});
