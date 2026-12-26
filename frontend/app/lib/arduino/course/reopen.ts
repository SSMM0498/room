/**
 * The course on screen when the page changes language: each language has its own
 * address, so the workshop is made again, and has to come back to the same place.
 */
export interface LeftCourse {
  workshop: 'arduino' | 'design';
  /** Id of the published course, or of the course of this browser. */
  id: string;
  published: boolean;
  t: number;
  playing: boolean;
  /** The viewer was working on their copy. */
  trying: boolean;
}

/** Past this delay the workshop was opened for something else. */
const STILL_WANTED_MS = 30_000;

let left: (LeftCourse & { at: number }) | null = null;

export function leaveCourse(course: LeftCourse): void {
  left = { ...course, at: Date.now() };
}

/** Gives it once. */
export function takeLeftCourse(workshop: LeftCourse['workshop']): LeftCourse | null {
  const found = left;
  left = null;
  return found && found.workshop === workshop && Date.now() - found.at < STILL_WANTED_MS ? found : null;
}
