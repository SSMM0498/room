import { COURSE_COLORS, FACE_EYES, FACE_MOUTHS, type Face } from '../types/school';

/** The face an account has until it makes its own: always the same for the same seed (its id). */
export function defaultFace(seed: string): Face {
  const n = [...seed].reduce((sum, letter) => (sum * 31 + letter.codePointAt(0)!) >>> 0, 7);
  return {
    color: COURSE_COLORS[n % COURSE_COLORS.length]!,
    eyes: FACE_EYES[(n >>> 5) % FACE_EYES.length]!,
    mouth: FACE_MOUTHS[(n >>> 9) % FACE_MOUTHS.length]!,
  };
}

/** The face in a value from outside, or null when a part of it is unknown. */
export function toFace(value: unknown): Face | null {
  const { color, eyes, mouth } = (value ?? {}) as Partial<Face>;
  const known = COURSE_COLORS.some(c => c === color) && FACE_EYES.some(e => e === eyes) && FACE_MOUTHS.some(m => m === mouth);
  return known ? { color: color!, eyes: eyes!, mouth: mouth! } : null;
}
