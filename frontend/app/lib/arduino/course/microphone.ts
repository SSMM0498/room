/** What both workshops need from the browser to record a voice. */

/** The format to record in, best first: only those the course storage accepts. Undefined when this browser has none. */
export function voiceFormat(): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined;
  return ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/ogg']
    .find(type => MediaRecorder.isTypeSupported(type));
}

/** Clear for speech; without it browsers take what music needs, three times as much to download. */
const VOICE_BITS_PER_SECOND = 48_000;

export function voiceRecorder(stream: MediaStream): MediaRecorder {
  return new MediaRecorder(stream, { mimeType: voiceFormat(), audioBitsPerSecond: VOICE_BITS_PER_SECOND });
}

const CHECK_EVERY_MS = 250;
/** Below this peak nobody is speaking, even far from the microphone. */
const HEARD_FROM = 0.005;
const NOTHING_HEARD_MS = 10_000;
/** Browsers cut the sound for an instant when the device changes. */
const MUTED_MS = 1000;

/**
 * Tells once when the microphone gives nothing: cut by the system, or not a
 * sound since the recording started. A silence after someone spoke is a
 * silence. Stops by itself when the microphone is given back.
 */
export function watchSilence(stream: MediaStream, isPaused: () => boolean, onSilent: () => void): void {
  const track = stream.getAudioTracks()[0];
  if (!track) return;
  let muted: ReturnType<typeof setTimeout> | null = null;
  let quietFor = 0;
  let context: AudioContext | null = null;
  let analyser: AnalyserNode | null = null;
  let told = false;
  const tell = () => {
    if (!told) onSilent();
    told = true;
  };
  try {
    context = new AudioContext();
    analyser = context.createAnalyser();
    // Long enough to hold all that was said since the last check: a short sound is not missed.
    analyser.fftSize = 16384;
    context.createMediaStreamSource(stream).connect(analyser);
  } catch {
    // No way to measure the level here: the browser still says when the microphone is cut.
    analyser = null;
  }
  const samples = new Float32Array(analyser?.fftSize ?? 0);
  track.addEventListener('mute', () => { muted ??= setTimeout(tell, MUTED_MS); });
  track.addEventListener('unmute', () => {
    if (muted) clearTimeout(muted);
    muted = null;
  });
  const timer = setInterval(() => {
    if (track.readyState === 'ended') {
      clearInterval(timer);
      if (muted) clearTimeout(muted);
      void context?.close().catch(() => {});
      return;
    }
    if (!analyser || context?.state !== 'running' || isPaused()) return;
    analyser.getFloatTimeDomainData(samples);
    if (samples.some(sample => Math.abs(sample) > HEARD_FROM)) {
      // The microphone works: nothing more to measure.
      analyser = null;
      return;
    }
    quietFor += CHECK_EVERY_MS;
    if (quietFor >= NOTHING_HEARD_MS) tell();
  }, CHECK_EVERY_MS);
}
