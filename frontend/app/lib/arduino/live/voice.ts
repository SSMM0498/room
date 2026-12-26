import { VOICE_BYTES, VOICE_PACKET } from './protocol';

/**
 * The instructor's voice during a live.
 *
 * It is cut into packets of 40 ms, each one readable alone: whoever joins hears
 * the voice from the next packet, on every browser. The sound is 16 kHz mono in
 * IMA ADPCM, 64 kbit/s. The recording kept for the replay is separate, and of
 * better quality.
 */

export const VOICE_RATE = 16_000;
/** What is kept ahead, so that an uneven network is not heard. */
const AHEAD_S = 0.2;
const MAX_AHEAD_S = 1;

const STEPS = [
  7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107, 118,
  130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963, 1060,
  1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358, 5894, 6484,
  7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767,
];
const INDEX = [-1, -1, -1, -1, 2, 4, 6, 8];
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

interface Coder { sample: number; index: number }

/** Moves the coder by one 4-bit code: the same arithmetic when writing and when reading. */
function step(coder: Coder, code: number): number {
  const size = STEPS[coder.index]!;
  let delta = size >> 3;
  if (code & 4) delta += size;
  if (code & 2) delta += size >> 1;
  if (code & 1) delta += size >> 2;
  coder.sample = clamp(coder.sample + (code & 8 ? -delta : delta), -32768, 32767);
  coder.index = clamp(coder.index + INDEX[code & 7]!, 0, 88);
  return coder.sample;
}

export class VoiceEncoder {
  private readonly coder: Coder = { sample: 0, index: 0 };

  /** Encodes `VOICE_PACKET` samples between -1 and 1. */
  encode(samples: Float32Array): Uint8Array<ArrayBuffer> {
    const packet = new Uint8Array(VOICE_BYTES);
    const view = new DataView(packet.buffer);
    view.setInt16(0, this.coder.sample, true);
    view.setUint8(2, this.coder.index);
    for (let i = 0; i < VOICE_PACKET; i++) {
      const wanted = Math.round(clamp(samples[i] ?? 0, -1, 1) * 32767);
      let diff = wanted - this.coder.sample;
      let code = 0;
      if (diff < 0) {
        code = 8;
        diff = -diff;
      }
      let size = STEPS[this.coder.index]!;
      for (const bit of [4, 2, 1]) {
        if (diff >= size) {
          code |= bit;
          diff -= size;
        }
        size >>= 1;
      }
      step(this.coder, code);
      packet[4 + (i >> 1)]! |= i & 1 ? code << 4 : code;
    }
    return packet;
  }
}

export function decodeVoice(packet: Uint8Array): Float32Array<ArrayBuffer> | null {
  if (packet.byteLength !== VOICE_BYTES) return null;
  const view = new DataView(packet.buffer, packet.byteOffset, packet.byteLength);
  const coder: Coder = { sample: view.getInt16(0, true), index: clamp(view.getUint8(2), 0, 88) };
  const samples = new Float32Array(VOICE_PACKET);
  for (let i = 0; i < VOICE_PACKET; i++) {
    const byte = packet[4 + (i >> 1)]!;
    samples[i] = step(coder, i & 1 ? byte >> 4 : byte & 15) / 32768;
  }
  return samples;
}

/** Brings the microphone's sound, in blocks of any size and rate, to packets of 16 kHz. */
export class VoiceCutter {
  private readonly packet = new Float32Array(VOICE_PACKET);
  private filled = 0;
  /** Input samples added up for the output sample in progress: the average keeps high sounds from folding back. */
  private sum = 0;
  private count = 0;
  private phase = 0;

  constructor(private readonly rate: number, private readonly onPacket: (samples: Float32Array) => void) {}

  push(block: Float32Array): void {
    for (const sample of block) {
      this.sum += sample;
      this.count++;
      this.phase += VOICE_RATE;
      while (this.phase >= this.rate) {
        this.phase -= this.rate;
        this.packet[this.filled++] = this.count > 0 ? this.sum / this.count : sample;
        this.sum = 0;
        this.count = 0;
        if (this.filled === VOICE_PACKET) {
          this.filled = 0;
          this.onPacket(this.packet);
        }
      }
    }
  }
}

const TAP = `registerProcessor('room-voice-tap', class extends AudioWorkletProcessor {
  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (channel) this.port.postMessage(channel.slice());
    return true;
  }
});`;

/** Sends the microphone. `open` tells whether to send now: not during a pause. */
export async function sendVoice(stream: MediaStream, open: () => boolean, send: (packet: Uint8Array<ArrayBuffer>) => void): Promise<() => void> {
  const context = new AudioContext();
  const url = URL.createObjectURL(new Blob([TAP], { type: 'text/javascript' }));
  try {
    await context.audioWorklet.addModule(url);
  } catch (error) {
    void context.close();
    throw error;
  } finally {
    URL.revokeObjectURL(url);
  }
  const encoder = new VoiceEncoder();
  const cutter = new VoiceCutter(context.sampleRate, samples => send(encoder.encode(samples)));
  const source = context.createMediaStreamSource(stream);
  const tap = new AudioWorkletNode(context, 'room-voice-tap', { numberOfOutputs: 1 });
  tap.port.onmessage = (event: MessageEvent<Float32Array>) => {
    if (open()) cutter.push(event.data);
  };
  // Connected to the output so that the browser runs it; it plays nothing.
  source.connect(tap).connect(context.destination);
  context.resume().catch(() => { /* closed before it started */ });
  return () => {
    tap.port.onmessage = null;
    source.disconnect();
    tap.disconnect();
    void context.close();
  };
}

/** Plays the packets one after the other. */
export class VoiceListener {
  private context: AudioContext | null = null;
  private nextAt = 0;

  constructor(private readonly onBlocked: (blocked: boolean) => void) {}

  receive(packet: Uint8Array): void {
    const samples = decodeVoice(packet);
    if (!samples) return;
    if (!this.context) {
      this.context = new AudioContext();
      this.context.onstatechange = () => this.onBlocked(this.context?.state === 'suspended');
      this.onBlocked(this.context.state === 'suspended');
      this.context.resume().catch(() => { /* closed while it waited for a click */ });
    }
    const { context } = this;
    // The browser waits for a click before it plays anything: what is said meanwhile is lost, not piled up.
    if (context.state !== 'running') return;
    const now = context.currentTime;
    if (this.nextAt < now) this.nextAt = now + AHEAD_S;
    if (this.nextAt > now + MAX_AHEAD_S) return;
    const buffer = context.createBuffer(1, samples.length, VOICE_RATE);
    buffer.copyToChannel(samples, 0);
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(context.destination);
    source.start(this.nextAt);
    this.nextAt += buffer.duration;
  }

  /** To call from a click. */
  unblock(): void {
    this.context?.resume().catch(() => { /* closed meanwhile */ });
  }

  dispose(): void {
    void this.context?.close();
    this.context = null;
  }
}
