import { afterEach, describe, expect, it, vi } from 'vitest';
import { VoiceDownload } from '~/lib/arduino/course/voice-download';

const element = (id: number[], body: number[]) => [...id, 0x40 | (body.length >> 8), body.length & 255, ...body];
/** A block every 100 ms, in clusters of one second. */
function webm(seconds: number): Uint8Array<ArrayBuffer> {
  return new Uint8Array([
    ...element([0x1A, 0x45, 0xDF, 0xA3], element([0x42, 0x82], [0x77, 0x65, 0x62, 0x6D])),
    0x18, 0x53, 0x80, 0x67, 0x01, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF,
    ...Array.from({ length: seconds }, (_, s) => element([0x1F, 0x43, 0xB6, 0x75], [
      ...element([0xE7], [(s * 1000) >> 8, (s * 1000) & 255]),
      ...Array.from({ length: 10 }, (__, i) => element([0xA3], [0x81, (i * 100) >> 8, (i * 100) & 255, 0x80, ...Array<number>(40).fill(s + 1)])).flat(),
    ])).flat(),
  ]);
}

/** A server that sends the file when the test says so. */
function server(file: Uint8Array<ArrayBuffer>, ranges = true) {
  const asked: string[] = [];
  let send!: ReadableStreamDefaultController<Uint8Array>;
  let at = 0;
  vi.stubGlobal('fetch', async (_url: string, init?: { headers?: { Range?: string } }) => {
    const range = init?.headers?.Range;
    asked.push(range ?? 'whole');
    at = range && ranges ? Number(/\d+/.exec(range)![0]) : 0;
    return new Response(new ReadableStream({ start(controller) { send = controller; } }), { status: range && ranges ? 206 : 200, headers: { 'content-type': 'audio/webm' } });
  });
  const settle = () => new Promise(resolve => setTimeout(resolve, 5));
  return {
    asked,
    async give(bytes: number) {
      await settle();
      send.enqueue(file.slice(at, at + bytes));
      at += bytes;
      await settle();
    },
    async cut() { send.error(new Error('cut')); await settle(); await settle(); },
    async end() { send.close(); await settle(); },
  };
}

afterEach(() => vi.unstubAllGlobals());
const heard = (voice: VoiceDownload, file: Uint8Array, at: number) => voice.ready(0, Number.MAX_SAFE_INTEGER, at, file.length);

describe('a voice that is arriving', () => {
  it('can be heard as soon as a few seconds of it are there', async () => {
    const file = webm(20);
    const net = server(file);
    const voice = new VoiceDownload('/voice', () => {});
    expect(voice.ready(0, file.length, 0, 20_000)).toBe(false);
    await net.give(Math.round(file.length / 10));
    expect(voice.ready(0, file.length, 0, 20_000)).toBe(false);
    await net.give(Math.round(file.length / 10));
    expect(voice.ready(0, file.length, 0, 20_000)).toBe(true);
    expect(voice.ready(0, file.length, 15_000, 20_000)).toBe(false);
    await net.give(file.length);
    expect(voice.ready(0, file.length, 15_000, 20_000)).toBe(true);
    await net.end();
    expect(new Uint8Array(await voice.slice(0, Number.MAX_SAFE_INTEGER).arrayBuffer())).toEqual(file);
  });

  it.each([true, false])('goes on where the connection was cut, or starts again when the server cannot (%s)', async (ranges) => {
    const file = webm(10);
    const net = server(file, ranges);
    const lost = vi.fn();
    const voice = new VoiceDownload('/voice', lost, 1);
    await net.give(1000);
    await net.cut();
    expect(net.asked).toEqual(['whole', 'bytes=1000-']);
    await net.give(file.length);
    await net.end();
    expect(new Uint8Array(await voice.slice(0, file.length).arrayBuffer())).toEqual(file);
    expect(lost).not.toHaveBeenCalled();
  });

  it('never holds the course for a voice that will not come', async () => {
    vi.stubGlobal('fetch', async () => new Response(null, { status: 500 }));
    const lost = vi.fn();
    const file = webm(5);
    const voice = new VoiceDownload('/voice', lost, 1);
    expect(heard(voice, file, 0)).toBe(false);
    await vi.waitFor(() => expect(lost).toHaveBeenCalledOnce());
    expect(heard(voice, file, 0)).toBe(true);
  });
});
