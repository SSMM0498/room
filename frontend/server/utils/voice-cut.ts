import { cutSound } from '#shared/utils/sound-cut';

/**
 * Where to cut the voice of a course so that nothing said after an instant leaves
 * the server. Pure functions (tests/school/voice-cut.test.ts).
 */

/** One stretch of the voice: see VoicePiece in app/lib/arduino/course/types.ts. */
interface Piece { o: number; l: number; from: number; at: number; d: number }

export interface VoiceCut {
  /** What to send of the stored file: [start, end[ in bytes, one after the other. */
  ranges: Array<[start: number, end: number]>;
  /** The layout of what is sent, for the recording that goes with it. */
  pieces: Piece[];
}

/** `voice` is the layout given by the recording, absent when the file is heard from the start. Null: send no voice. */
export function cutVoice(bytes: Uint8Array, voice: unknown, until: number): VoiceCut | null {
  if (until <= 0) return null;
  const laidOut = Array.isArray(voice);
  const pieces: Piece[] = laidOut ? voice : [{ o: 0, l: bytes.length, from: 0, at: 0, d: until }];
  const cut: VoiceCut = { ranges: [], pieces: [] };
  let sent = 0;
  for (const { o, l, from, at, d } of pieces) {
    if (![o, l, from, at, d].every(n => Number.isFinite(n) && n >= 0)) return null;
    if (at >= until) continue;
    const heard = Math.min(d, until - at);
    const length = cutSound(bytes.subarray(o, o + l), from + heard);
    if (length === null) return null;
    cut.ranges.push([o, o + length]);
    cut.pieces.push({ o: sent, l: length, from, at, d: heard });
    sent += length;
  }
  return cut.ranges.length ? cut : null;
}
