import { describe, expect, it } from 'vitest';
import { VOICE_BYTES, VOICE_PACKET } from '~/lib/arduino/live/protocol';
import { decodeVoice, VOICE_RATE, VoiceCutter, VoiceEncoder } from '~/lib/arduino/live/voice';

const tone = (rate: number, seconds: number, hz = 300) =>
  Float32Array.from({ length: rate * seconds }, (_, i) => 0.5 * Math.sin(2 * Math.PI * hz * i / rate));

describe('the voice of a live', () => {
  it('comes back close to what was said, each packet read alone', () => {
    const packets: Array<{ said: Float32Array; heard: Float32Array }> = [];
    const encoder = new VoiceEncoder();
    const cutter = new VoiceCutter(48_000, (samples) => {
      const bytes = encoder.encode(samples);
      expect(bytes.byteLength).toBe(VOICE_BYTES);
      packets.push({ said: samples.slice(), heard: decodeVoice(bytes)! });
    });
    const sound = tone(48_000, 1);
    for (let i = 0; i < sound.length; i += 128) cutter.push(sound.subarray(i, i + 128));
    expect(packets).toHaveLength(VOICE_RATE / VOICE_PACKET);
    const { said, heard } = packets[10]!;
    const power = (list: Float32Array) => list.reduce((sum, v) => sum + v * v, 0);
    expect(power(said.map((v, i) => v - heard[i]!)) / power(said)).toBeLessThan(0.01);
  });

  it('keeps the length at a rate that is not a multiple of 16 kHz', () => {
    let count = 0;
    const cutter = new VoiceCutter(44_100, () => { count++; });
    cutter.push(tone(44_100, 2));
    expect(count).toBe(50);
  });

  it('refuses a packet of the wrong size', () => {
    expect(decodeVoice(new Uint8Array(12))).toBeNull();
  });
});
