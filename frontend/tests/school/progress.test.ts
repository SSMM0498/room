import { describe, expect, it } from 'vitest';
import {
  emptyProgress, isCourseCompleted, pathMark, toProgressState, withCheckpoint, withCompletion, withPosition,
} from '../../server/utils/progress';

const noCheckpoints = { duration: 100_000, checkpoints: [] };
const withCheckpoints = { duration: 100_000, checkpoints: [{ id: 'a' }, { id: 'b' }] };

describe('completion', () => {
  it('a course without checkpoints completes at 95% of its duration', () => {
    expect(isCourseCompleted(noCheckpoints, { furthest: 94_999, passed: [] })).toBe(false);
    expect(isCourseCompleted(noCheckpoints, { furthest: 95_000, passed: [] })).toBe(true);
  });

  it('a course of unknown duration never completes by position', () => {
    expect(isCourseCompleted({ duration: 0, checkpoints: [] }, { furthest: 10_000, passed: [] })).toBe(false);
  });

  it('a course with checkpoints needs all of them passed, whatever the position', () => {
    expect(isCourseCompleted(withCheckpoints, { furthest: 100_000, passed: ['a'] })).toBe(false);
    expect(isCourseCompleted(withCheckpoints, { furthest: 0, passed: ['b', 'a'] })).toBe(true);
  });

  it('sets completed_at once and keeps it', () => {
    const first = withCompletion(noCheckpoints, { ...emptyProgress(), furthest: 100_000 }, new Date('2026-01-01T00:00:00Z'));
    expect(first.completed).toBe(true);
    expect(first.completed_at).toBe('2026-01-01T00:00:00.000Z');
    const again = withCompletion(noCheckpoints, first, new Date('2027-01-01T00:00:00Z'));
    expect(again.completed_at).toBe(first.completed_at);
  });

  it('stays completed if the course gains a checkpoint later', () => {
    const done = withCompletion(noCheckpoints, { ...emptyProgress(), furthest: 100_000 });
    expect(withCompletion(withCheckpoints, done).completed).toBe(true);
  });
});

describe('in a path', () => {
  it('a course watched to its end says how many exercises are left', () => {
    const seen = { ...emptyProgress(), furthest: 100_000, passed: ['a'], skipped: ['b'] };
    expect(pathMark(withCheckpoints, seen)).toEqual({ completed: false, watched: true, exercisesLeft: 1 });
    expect(pathMark(withCheckpoints, { ...seen, furthest: 50_000 }).watched).toBe(false);
  });

  it('nothing is left of a completed course, even with an exercise added since', () => {
    expect(pathMark(withCheckpoints, { ...emptyProgress(), completed: true, passed: ['a'] }).exercisesLeft).toBe(0);
  });
});

describe('position', () => {
  it('furthest only grows and the position stays within the course', () => {
    let p = withPosition(emptyProgress(), 60_000, 100_000);
    p = withPosition(p, 20_000, 100_000);
    expect(p).toMatchObject({ position: 20_000, furthest: 60_000 });
    p = withPosition(p, 500_000, 100_000);
    expect(p).toMatchObject({ position: 100_000, furthest: 100_000 });
    expect(withPosition(p, -5, 100_000).position).toBe(0);
  });
});

describe('checkpoints', () => {
  it('passed removes from skipped, and skipped never replaces passed', () => {
    let p = withCheckpoint(emptyProgress(), 'a', 'skipped');
    expect(p.skipped).toEqual(['a']);
    p = withCheckpoint(p, 'a', 'passed');
    expect(p).toMatchObject({ passed: ['a'], skipped: [] });
    p = withCheckpoint(p, 'a', 'skipped');
    expect(p).toMatchObject({ passed: ['a'], skipped: [] });
  });

  it('does not list a checkpoint twice', () => {
    let p = withCheckpoint(emptyProgress(), 'a', 'passed');
    p = withCheckpoint(p, 'a', 'passed');
    expect(p.passed).toEqual(['a']);
  });
});

describe('toProgressState', () => {
  it('reads a record with empty JSON fields', () => {
    expect(toProgressState({ position: 5, furthest: null, passed: null, skipped: 'x', completed: false, completed_at: '' }))
      .toEqual({ position: 5, furthest: 0, passed: [], skipped: [], completed: false, completed_at: null });
    expect(toProgressState(null)).toEqual(emptyProgress());
  });
});
