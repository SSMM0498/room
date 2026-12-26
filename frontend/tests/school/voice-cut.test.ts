import { describe, expect, it } from 'vitest';
import { cutSound } from '#shared/utils/sound-cut';
import { cutVoice } from '../../server/utils/voice-cut';

const element = (id: number[], body: number[], unknown = false) => [...id, ...(unknown ? [0xFF] : [0x40 | (body.length >> 8), body.length & 255]), ...body];
const block = (ms: number, mark: number) => element([0xA3], [0x81, ms >> 8, ms & 255, 0x80, ...Array<number>(40).fill(mark)]);
/** A block every 100 ms, in clusters of one second; each block holds the number of its second. */
function webm(seconds: number, live = false): Uint8Array {
  const clusters = Array.from({ length: seconds }, (_, s) => element([0x1F, 0x43, 0xB6, 0x75], [
    ...element([0xE7], [(s * 1000) >> 8, (s * 1000) & 255]), ...Array.from({ length: 10 }, (__, i) => block(i * 100, s + 1)).flat(),
  ], live)).flat();
  return new Uint8Array([
    ...element([0x1A, 0x45, 0xDF, 0xA3], element([0x42, 0x82], [0x77, 0x65, 0x62, 0x6D])),
    0x18, 0x53, 0x80, 0x67, 0x01, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF,
    // Empty space whose length takes eight bytes, as ffmpeg writes it.
    0xEC, 0x01, 0, 0, 0, 0, 0, 0, 88, ...Array<number>(88).fill(0), ...clusters,
  ]);
}
const page = (samples: number, body: number[]) => [0x4F, 0x67, 0x67, 0x53, 0, 0, ...Array.from({ length: 8 }, (_, i) => Math.floor(samples / 256 ** i) & 255), ...Array<number>(12).fill(0), 1, body.length, ...body];

describe('the voice of a preview', () => {
  it.each([false, true])('stops at the block where the preview ends (live recording: %s)', (live) => {
    const file = webm(5, live);
    const cut = file.subarray(0, cutSound(file, 2000)!);
    expect(cut.filter(byte => byte === 2).length).toBeGreaterThan(300);
    // Forty bytes in a row of the third second: none.
    expect(Buffer.from(cut).includes(Buffer.alloc(40, 3))).toBe(false);
    expect(cutSound(file, 60_000)).toBe(file.length);
  });

  it('stops at a page of an Ogg file', () => {
    const head = page(0, [0x4F, 0x70, 0x75, 0x73, 0x48, 0x65, 0x61, 0x64, 1, 1, 0, 0]);
    const first = page(48_000, Array(50).fill(1));
    expect(cutSound(new Uint8Array([...head, ...first, ...page(96_000, Array(50).fill(2))]), 1000)).toBe(head.length + first.length);
  });

  it('is not sent when the file cannot be read, or when there is no preview', () => {
    expect(cutSound(new Uint8Array(1000).fill(7), 1000)).toBeNull();
    expect(cutSound(new Uint8Array(0), 1000)).toBeNull();
    expect(cutVoice(webm(3), undefined, 0)).toBeNull();
    expect(cutVoice(webm(3), [{ o: -5, l: 10, from: 0, at: 0, d: 10 }], 1000)).toBeNull();
  });

  it('follows the layout of a file that holds several recordings', () => {
    const [old, take] = [webm(5), webm(2)];
    const file = new Uint8Array([...old, ...take]);
    const cut = cutVoice(file, [
      { o: old.length, l: take.length, from: 0, at: 0, d: 2000 },
      { o: 0, l: old.length, from: 2000, at: 2000, d: 3000 },
    ], 2000)!;
    // The chapter recorded again only: the first recording is heard later.
    expect(cut.ranges).toEqual([[old.length, file.length]]);
    expect(cut.pieces).toEqual([{ o: 0, l: take.length, from: 0, at: 0, d: 2000 }]);
  });
});
