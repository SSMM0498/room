import { EBML, readElement, uint, vintLength } from './ebml';

/**
 * Where a voice can be cut. Nothing is encoded again: a WebM or Ogg file stays
 * readable when it stops between two blocks of sound. Used by the server for the
 * preview of a premium course, and by the workshop to play a voice that is still
 * arriving.
 */

/** Read element by element; the others are stepped over. */
const OPENED = new Set<number>([EBML.SEGMENT, EBML.INFO, EBML.CLUSTER, EBML.BLOCK_GROUP]);

/** The offset of the first block at or after `until` ms, or null when the file is not understood. */
function cutWebm(bytes: Uint8Array, until: number): number | null {
  let at = 0;
  let scale = 1_000_000; // nanoseconds
  let cluster = 0;
  let group = 0;
  let blocks = 0;
  while (at < bytes.length) {
    const element = readElement(bytes, at);
    if (!element) {
      const idLength = vintLength(bytes[at]);
      return idLength && idLength <= 4 && blocks ? at : null;
    }
    const { id, body, size } = element;
    if (at === 0 && id !== EBML.HEADER) return null;
    if (size === Infinity && !OPENED.has(id)) return null;
    if (id === EBML.TIMECODE_SCALE && body + size <= bytes.length) scale = uint(bytes, body, size);
    else if (id === EBML.TIMECODE && body + size <= bytes.length) cluster = uint(bytes, body, size);
    else if (id === EBML.BLOCK_GROUP) group = at;
    else if (id === EBML.SIMPLE_BLOCK || id === EBML.BLOCK) {
      const track = vintLength(bytes[body]);
      if (!track || body + track + 2 > bytes.length) return at;
      const relative = (uint(bytes, body + track, 2) << 16) >> 16;
      if ((cluster + relative) * scale / 1e6 >= until) return id === EBML.BLOCK ? group : at;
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
