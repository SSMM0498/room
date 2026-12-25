/**
 * Where to cut the voice of a course so that nothing said after an instant leaves
 * the server. Nothing is encoded again: a WebM or Ogg file stays readable when it
 * stops between two blocks of sound. Pure functions (tests/school/voice-cut.test.ts).
 */

/** One stretch of the voice: see VoicePiece in app/lib/arduino/course/types.ts. */
interface Piece { o: number; l: number; from: number; at: number; d: number }

export interface VoiceCut {
  /** What to send of the stored file: [start, end[ in bytes, one after the other. */
  ranges: Array<[start: number, end: number]>;
  /** The layout of what is sent, for the recording that goes with it. */
  pieces: Piece[];
}

const EBML_HEADER = 0x1A45DFA3;
const SEGMENT = 0x18538067;
const INFO = 0x1549A966;
const CLUSTER = 0x1F43B675;
const TIMECODE_SCALE = 0x2AD7B1;
const TIMECODE = 0xE7;
const SIMPLE_BLOCK = 0xA3;
const BLOCK_GROUP = 0xA0;
const BLOCK = 0xA1;
/** Read element by element; the others are stepped over. */
const OPENED = new Set([SEGMENT, INFO, CLUSTER, BLOCK_GROUP]);

const uint = (bytes: Uint8Array, at: number, length: number): number => {
  let value = 0;
  for (let i = 0; i < length; i++) value = value * 256 + bytes[at + i]!;
  return value;
};

/** Length in bytes of the variable-size number that starts here, 0 when there is none. */
const vintLength = (first: number | undefined): number => (first ? Math.clz32(first) - 23 : 0);

/** The offset of the first block at or after `until` ms, or null when the file is not understood. */
function cutWebm(bytes: Uint8Array, until: number): number | null {
  let at = 0;
  let scale = 1_000_000; // nanoseconds
  let cluster = 0;
  let group = 0;
  let blocks = 0;
  while (at < bytes.length) {
    const idLength = vintLength(bytes[at]);
    if (!idLength || idLength > 4) return null;
    const sizeLength = vintLength(bytes[at + idLength]);
    const body = at + idLength + sizeLength;
    if (!sizeLength || body > bytes.length) return blocks ? at : null;
    const id = uint(bytes, at, idLength);
    if (at === 0 && id !== EBML_HEADER) return null;
    // Without the bit that marks its length, taken off first: with it, a long number would be rounded.
    // Ones only means "unknown", which is only said of what is opened anyway.
    const marker = 0x80 >> (sizeLength - 1);
    const size = (bytes[at + idLength]! - marker) * 2 ** (8 * (sizeLength - 1)) + uint(bytes, at + idLength + 1, sizeLength - 1);

    if (id === TIMECODE_SCALE && body + size <= bytes.length) scale = uint(bytes, body, size);
    else if (id === TIMECODE && body + size <= bytes.length) cluster = uint(bytes, body, size);
    else if (id === BLOCK_GROUP) group = at;
    else if (id === SIMPLE_BLOCK || id === BLOCK) {
      const track = vintLength(bytes[body]);
      if (!track || body + track + 2 > bytes.length) return at;
      const relative = (uint(bytes, body + track, 2) << 16) >> 16;
      if ((cluster + relative) * scale / 1e6 >= until) return id === BLOCK ? group : at;
      blocks++;
    }
    at = OPENED.has(id) ? body : body + size;
  }
  return blocks ? bytes.length : null;
}

/** The same for Ogg Opus, whose pages give the time they end at in 1/48000 s. */
function cutOgg(bytes: Uint8Array, until: number): number | null {
  let at = 0;
  let skip = 0;
  let pages = 0;
  while (at + 27 <= bytes.length) {
    if (uint(bytes, at, 4) !== 0x4F676753) return null; // "OggS"
    const segments = bytes[at + 26]!;
    let size = 27 + segments;
    for (let i = 0; i < segments; i++) size += bytes[at + 27 + i] ?? 0;
    if (pages === 0) {
      const head = at + 27 + segments;
      if (uint(bytes, head, 4) !== 0x4F707573) return null; // "Opus"
      skip = bytes[head + 10]! + bytes[head + 11]! * 256;
    }
    let end = 0;
    for (let i = 7; i >= 0; i--) end = end * 256 + bytes[at + 6 + i]!;
    // All ones: no packet ends on this page, so its time is not known yet; the next page tells.
    if (end < 2 ** 63 && (end - skip) / 48 > until) return at;
    pages++;
    at += size;
  }
  return pages ? Math.min(at, bytes.length) : null;
}

/** How many bytes of this recording may be sent for its first `until` ms, or null when it cannot be cut. */
export function cutSound(bytes: Uint8Array, until: number): number | null {
  if (until <= 0 || bytes.length < 32) return null;
  return bytes[0] === 0x4F ? cutOgg(bytes, until) : cutWebm(bytes, until);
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
