import { describe, expect, it } from 'vitest';
import { tidyVoice, trimWebm } from '~/lib/arduino/course/voice-trim';
import { cutSound } from '~~/server/utils/voice-cut';
import { EBML, readElement, uint } from '#shared/utils/ebml';

const element = (id: number[], body: number[], unknown = false) => [...id, ...(unknown ? [0xFF] : [0x40 | (body.length >> 8), body.length & 255]), ...body];
const simple = (ms: number, mark: number) => element([0xA3], [0x81, (ms >> 8) & 255, ms & 255, 0x80, ...Array<number>(40).fill(mark)]);
const grouped = (ms: number, mark: number) => element([0xA0], [...element([0x9B], [100]), ...element([0xA1], [0x81, (ms >> 8) & 255, ms & 255, 0, ...Array<number>(40).fill(mark)])]);

/** A block every 100 ms, in clusters of one second; each block holds the number of its second, from 1. */
function webm(seconds: number, options: { live?: boolean; groups?: boolean; first?: number } = {}): Uint8Array<ArrayBuffer> {
  const { live = false, groups = false, first = 1 } = options;
  const clusters = Array.from({ length: seconds }, (_, s) => element([0x1F, 0x43, 0xB6, 0x75], [
    ...element([0xE7], [(s * 1000) >> 16, ((s * 1000) >> 8) & 255, (s * 1000) & 255]),
    ...Array.from({ length: 10 }, (__, i) => (groups ? grouped : simple)(i * 100, s + first)).flat(),
  ], live)).flat();
  return new Uint8Array([
    ...element([0x1A, 0x45, 0xDF, 0xA3], element([0x42, 0x82], [0x77, 0x65, 0x62, 0x6D])),
    0x18, 0x53, 0x80, 0x67, 0x01, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF,
    ...element([0x15, 0x49, 0xA9, 0x66], [...element([0x2A, 0xD7, 0xB1], [0x0F, 0x42, 0x40]), ...element([0x44, 0x89], [1, 2, 3, 4])]),
    ...element([0x16, 0x54, 0xAE, 0x6B], [0xAE, 0x81, 7]),
    ...clusters,
  ]);
}

/** [time, mark] of every block of a file. */
function heard(file: Uint8Array): Array<[number, number]> {
  const found: Array<[number, number]> = [];
  let cluster = 0;
  for (let at = 0; at < file.length;) {
    const { id, body, size } = readElement(file, at)!;
    if (id === EBML.TIMECODE) cluster = uint(file, body, size);
    if (id === EBML.SIMPLE_BLOCK || id === EBML.BLOCK) found.push([cluster + uint(file, body + 1, 2), file[body + 10]!]);
    at = ([EBML.SEGMENT, EBML.CLUSTER, EBML.BLOCK_GROUP] as number[]).includes(id) ? body : body + size;
  }
  return found;
}
const holds = (file: Uint8Array, mark: number) => Buffer.from(file).includes(Buffer.alloc(40, mark));

describe('a voice that was replaced', () => {
  it.each([{}, { live: true }, { groups: true }])('leaves only the sound asked for, counted from zero (%o)', (options) => {
    const file = webm(20, options);
    const cut = trimWebm(file, 3050, 12_000)!;
    // From the block heard at that instant: 50 ms inside it.
    expect(cut.from).toBe(50);
    const blocks = heard(cut.bytes);
    expect(blocks[0]).toEqual([0, 4]);
    expect(blocks.at(-1)).toEqual([8900, 12]);
    expect(blocks.map(([time]) => time)).toEqual(Array.from({ length: 90 }, (_, i) => i * 100));
    for (const gone of [1, 2, 3, 13, 14, 20]) expect(holds(cut.bytes, gone)).toBe(false);
    // The length it announced was the one of the whole recording.
    expect(Buffer.from(cut.bytes).includes(Buffer.from([0x44, 0x89]))).toBe(false);
    // The server can still cut the preview of a premium course in it.
    expect(cutSound(cut.bytes, 1000)).toBeLessThan(cut.bytes.length / 4);
  });

  it('gives the same file when there is nothing more to take out', () => {
    const once = trimWebm(webm(6), 1050, 4000)!;
    const twice = trimWebm(once.bytes, once.from, once.from + 2950)!;
    expect(twice.from).toBe(once.from);
    expect(Buffer.from(twice.bytes).equals(Buffer.from(once.bytes))).toBe(true);
  });

  it('refuses what it cannot read', () => {
    for (const bytes of [[], [1, 2, 3], Array<number>(500).fill(0x4F), Array<number>(500).fill(0)]) expect(trimWebm(new Uint8Array(bytes), 0, 10)).toBeNull();
    for (let length = 0; length < 200; length++) expect(() => trimWebm(webm(1).subarray(0, length), 0, 10)).not.toThrow();
  });

  it('is taken out of the file of the course, and the layout follows', async () => {
    const [old, take] = [webm(10), webm(2, { first: 50 })];
    // The chapter from 3 to 6 s was recorded again, in 2 s.
    const { audio, pieces, clean } = await tidyVoice(new Blob([old, take], { type: 'audio/webm' }), [
      { o: 0, l: old.length, from: 0, at: 0, d: 3000 },
      { o: old.length, l: take.length, from: 0, at: 3000, d: 2000 },
      { o: 0, l: old.length, from: 6000, at: 5000, d: 4000 },
    ]);
    const file = new Uint8Array(await audio.arrayBuffer());
    expect(clean).toBe(true);
    expect(audio.type).toBe('audio/webm');
    for (const gone of [4, 5, 6]) expect(holds(file, gone)).toBe(false);
    for (const kept of [1, 3, 7, 10, 50, 51]) expect(holds(file, kept)).toBe(true);
    expect(pieces.map(({ from, at, d }) => [from, at, d])).toEqual([[0, 0, 3000], [0, 3000, 2000], [0, 5000, 4000]]);
    for (const { o, l } of pieces) expect(uint(file.subarray(o, o + l), 0, 4)).toBe(EBML.HEADER);
    expect(pieces.at(-1)!.o + pieces.at(-1)!.l).toBe(file.length);
  });

  it('is kept whole, once, in a format that cannot be read', async () => {
    const other = new Uint8Array(300).fill(9);
    const { audio, pieces, clean } = await tidyVoice(new Blob([other]), [{ o: 0, l: 300, from: 0, at: 0, d: 10 }, { o: 0, l: 300, from: 20, at: 10, d: 10 }]);
    expect(clean).toBe(false);
    expect(audio.size).toBe(300);
    expect(pieces.map(piece => piece.o)).toEqual([0, 0]);
  });
});
