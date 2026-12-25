import { EBML, readElement, uint, vintLength } from '#shared/utils/ebml';
import type { VoicePiece } from './types';

/**
 * Takes out of the voice file what the course no longer lets hear: the voice of a
 * chapter recorded again must not stay in a file that anyone may download.
 *
 * Nothing is encoded again. A WebM file is a header, then small blocks of sound
 * (20 to 60 ms) that each say when they are heard: the blocks still heard are
 * copied after the header, with their times counted from the first one.
 * Only WebM, which every browser that records for rOOm can write (tests/arduino/voice-trim.test.ts).
 */

interface Block { bytes: Uint8Array; /** Where its two bytes of time are. */ timeAt: number; time: number }

/** A new cluster at least this often (ms): a block counts its time from its cluster, on 16 bits. */
const CLUSTER_MS = 5000;

const number = (value: number, length: number) => Array.from({ length }, (_, i) => Math.floor(value / 256 ** (length - 1 - i)) & 255);
const element = (id: number[], body: Uint8Array[]): Uint8Array[] => {
  const size = body.reduce((sum, part) => sum + part.length, 0);
  // Its length on eight bytes: 0x01, then seven bytes.
  return [new Uint8Array([...id, 0x01, ...number(size, 7)]), ...body];
};

function join(parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const all = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.length;
  }
  return all;
}

/** The recording from `from` to `to` ms, and where to start in it; null when the file is not understood. */
export function trimWebm(file: Uint8Array, from: number, to: number): { bytes: Uint8Array<ArrayBuffer>; from: number } | null {
  const first = readElement(file, 0);
  if (first?.id !== EBML.HEADER || !Number.isFinite(first.size)) return null;
  const header = file.slice(0, first.body + first.size);
  const segment = readElement(file, header.length);
  if (segment?.id !== EBML.SEGMENT) return null;

  let info: Uint8Array | null = null;
  let tracks: Uint8Array | null = null;
  let scale = 1; // ms
  let cluster = 0;
  const blocks: Block[] = [];
  let at = segment.body;
  while (at < file.length) {
    const found = readElement(file, at);
    // The end of a recording that was cut short.
    if (!found) break;
    const { id, body, size } = found;
    const end = body + size;
    if (id === EBML.CLUSTER) {
      at = body;
      continue;
    }
    if (!Number.isFinite(size)) return null;
    if (end > file.length) break;
    if (id === EBML.INFO) {
      info = file.slice(at, end);
      const shift = body - at;
      for (let i = shift; i < info.length;) {
        const inside = readElement(info, i);
        if (!inside || !Number.isFinite(inside.size)) return null;
        const next = inside.body + inside.size;
        if (inside.id === EBML.TIMECODE_SCALE) scale = uint(info, inside.body, inside.size) / 1e6;
        // The length of the whole recording is no longer true: turned into empty space of the same size.
        if (inside.id === EBML.DURATION) info.set([0xEC, 0x80 | (next - i - 2), ...Array<number>(next - i - 2).fill(0)], i);
        i = next;
      }
    } else if (id === EBML.TRACKS) tracks = file.slice(at, end);
    else if (id === EBML.TIMECODE) cluster = uint(file, body, size);
    else if (id === EBML.SIMPLE_BLOCK || id === EBML.BLOCK_GROUP) {
      let block = body;
      if (id === EBML.BLOCK_GROUP) {
        let inside = readElement(file, block);
        while (inside && inside.id !== EBML.BLOCK && inside.body + inside.size < end) inside = readElement(file, block = inside.body + inside.size);
        if (inside?.id !== EBML.BLOCK) return null;
        block = inside.body;
      }
      const timeAt = block + vintLength(file[block]);
      if (timeAt + 2 > end) return null;
      blocks.push({ bytes: file.subarray(at, end), timeAt: timeAt - at, time: cluster + ((uint(file, timeAt, 2) << 16) >> 16) });
    }
    at = end;
  }
  if (!info || !tracks || !(scale > 0) || blocks.length === 0) return null;

  // From the block being heard at `from`: the last one that starts before it.
  let start = blocks.findIndex(block => block.time * scale > from);
  start = start === -1 ? blocks.length - 1 : Math.max(0, start - 1);
  const kept = blocks.slice(start).filter(block => block.time * scale < to);
  const base = blocks[start]!.time;

  const clusters: Uint8Array[] = [];
  let group: Uint8Array[] = [];
  let open = 0;
  const close = () => {
    if (group.length > 0) clusters.push(...element([0x1F, 0x43, 0xB6, 0x75], [new Uint8Array([EBML.TIMECODE, 0x88, ...number(open, 8)]), ...group]));
    group = [];
  };
  for (const { bytes, timeAt, time } of kept) {
    const now = time - base;
    if (group.length === 0 || now < open || (now - open) * scale >= CLUSTER_MS) {
      close();
      open = Math.max(0, now);
    }
    const copy = bytes.slice();
    copy.set(number((now - open) & 0xFFFF, 2), timeAt);
    group.push(copy);
  }
  close();
  return { bytes: join([header, ...element([0x18, 0x53, 0x80, 0x67], [info, tracks, ...clusters])]), from: Math.max(0, from - base * scale) };
}

export interface TidyVoice {
  audio: Blob;
  pieces: VoicePiece[];
  /** False when a recording could not be read: it is kept whole, with what is no longer heard. */
  clean: boolean;
}

/** The voice of a course with only what is heard in it. `pieces` is its layout. */
export async function tidyVoice(audio: Blob, pieces: VoicePiece[]): Promise<TidyVoice> {
  const file = new Uint8Array(await audio.arrayBuffer());
  const parts: Uint8Array<ArrayBuffer>[] = [];
  const kept: VoicePiece[] = [];
  const whole = new Map<string, number>();
  let size = 0;
  let clean = true;
  for (const piece of pieces) {
    if (piece.d <= 0) continue;
    const recording = file.slice(piece.o, piece.o + piece.l);
    const trimmed = trimWebm(recording, piece.from, piece.from + piece.d);
    const key = `${piece.o}:${piece.l}`;
    if (!trimmed) clean = false;
    // Kept whole, it is stored once whatever the number of pieces it gives.
    const known = trimmed ? undefined : whole.get(key);
    const bytes = trimmed?.bytes ?? recording;
    kept.push({ ...piece, o: known ?? size, l: bytes.length, from: trimmed?.from ?? piece.from });
    if (known !== undefined) continue;
    if (!trimmed) whole.set(key, size);
    parts.push(bytes);
    size += bytes.length;
  }
  return { audio: new Blob(parts, { type: audio.type }), pieces: kept, clean };
}
