import { describe, expect, it } from 'vitest';
import { lockedSteps } from '../../server/utils/path-order';

describe('lockedSteps', () => {
  const steps = (text: string) => text.split(' ').map((one, i) => ({ id: String(i + 1), completed: one === 'done', finishable: one !== 'partial' }));
  const locks = (text: string) => Object.fromEntries(lockedSteps(steps(text)));

  it('opens the first course only, to begin with', () => {
    expect(locks('todo todo todo')).toEqual({ 2: '1', 3: '2' });
  });

  it('opens a course once the one before is completed', () => {
    expect(locks('done todo todo')).toEqual({ 3: '2' });
    expect(locks('done done todo')).toEqual({});
  });

  it('keeps open what was already completed, and what follows it', () => {
    expect(locks('todo done todo todo')).toEqual({ 4: '3' });
  });

  it('is not held back by a course that cannot be completed', () => {
    expect(locks('partial todo todo')).toEqual({ 3: '2' });
    expect(locks('todo partial todo')).toEqual({ 2: '1', 3: '1' });
  });
});
