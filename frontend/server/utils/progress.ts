import type { CheckpointSummary, CourseProgress, PathMark } from '#shared/types/school';
import { COMPLETION_SHARE } from '#shared/types/school';

/**
 * Pure rules of the learner's progress. They hold no database or request code,
 * so that tests/school/progress.test.ts can run them without a server.
 */

/** What is stored of a learner's progress in a course. */
export interface ProgressState {
  position: number;
  furthest: number;
  passed: string[];
  skipped: string[];
  completed: boolean;
  completed_at: string | null;
}

export const emptyProgress = (): ProgressState => ({
  position: 0, furthest: 0, passed: [], skipped: [], completed: false, completed_at: null,
});

/** A JSON field comes back as null, or as anything: keep only the strings. */
export function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
}

/**
 * Completed when every checkpoint of the course is passed (skipped ones do not
 * count). A course without checkpoints is completed when the learner got to
 * 95% of its duration.
 */
export function isCourseCompleted(
  course: { duration: number; checkpoints: Pick<CheckpointSummary, 'id'>[] },
  progress: Pick<ProgressState, 'furthest' | 'passed'>,
): boolean {
  if (course.checkpoints.length) {
    return course.checkpoints.every(c => progress.passed.includes(c.id));
  }
  return course.duration > 0 && progress.furthest >= course.duration * COMPLETION_SHARE;
}

/** Where a learner is in a course of a path: completed, or watched to its end with exercises left. */
export function pathMark(
  course: { duration: number; checkpoints: Pick<CheckpointSummary, 'id'>[] },
  progress: Pick<ProgressState, 'furthest' | 'passed' | 'completed'>,
): PathMark {
  return {
    completed: progress.completed,
    watched: course.duration > 0 && progress.furthest >= course.duration * COMPLETION_SHARE,
    exercisesLeft: progress.completed ? 0 : course.checkpoints.filter(c => !progress.passed.includes(c.id)).length,
  };
}

/** Applies the completion rule once: a completed course stays completed, with its first date. */
export function withCompletion(
  course: { duration: number; checkpoints: Pick<CheckpointSummary, 'id'>[] },
  progress: ProgressState,
  now = new Date(),
): ProgressState {
  if (progress.completed) return progress;
  if (!isCourseCompleted(course, progress)) return progress;
  return { ...progress, completed: true, completed_at: now.toISOString() };
}

/** Moves the position; the furthest instant only ever grows. */
export function withPosition(progress: ProgressState, position: number, duration: number): ProgressState {
  const at = Math.max(0, Math.round(position));
  const bounded = duration > 0 ? Math.min(at, duration) : at;
  return { ...progress, position: bounded, furthest: Math.max(progress.furthest, bounded) };
}

/** A passed checkpoint is no longer skipped; a skipped one never replaces a passed one. */
export function withCheckpoint(progress: ProgressState, id: string, result: 'passed' | 'skipped'): ProgressState {
  if (result === 'passed') {
    return {
      ...progress,
      passed: progress.passed.includes(id) ? progress.passed : [...progress.passed, id],
      skipped: progress.skipped.filter(s => s !== id),
    };
  }
  if (progress.passed.includes(id)) return progress;
  return { ...progress, skipped: progress.skipped.includes(id) ? progress.skipped : [...progress.skipped, id] };
}

/** From a `progress` record (or anything shaped like one). */
export function toProgressState(row: Record<string, unknown> | null | undefined): ProgressState {
  if (!row) return emptyProgress();
  return {
    position: Number(row.position) || 0,
    furthest: Number(row.furthest) || 0,
    passed: stringList(row.passed),
    skipped: stringList(row.skipped),
    completed: !!row.completed,
    completed_at: (row.completed_at as string) || null,
  };
}

export const toCourseProgress = (state: ProgressState): CourseProgress => ({ ...state });
