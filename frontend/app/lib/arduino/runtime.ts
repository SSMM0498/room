import type { ArduinoDebugInfo } from '~~/shared/utils/arduino';
import type { ActionLogEntry, ArduinoMontage, SimTrace, SimulationSnapshot } from '~/types/arduino';
import type { SimEvent, SimRequest } from './sim/protocol';
import type { RunnerScript, StepCommand } from './sim/runner';
import { RealtimeRunner } from './sim/runner';
import SimWorker from './sim/sim.worker?worker';

export interface RuntimeCallbacks {
  onSnapshot: (snap: SimulationSnapshot) => void;
  /** Text the program sent on the serial link, decoded as UTF-8. */
  onSerialText: (text: string) => void;
  onActionLog?: (entry: ActionLogEntry) => void;
  onError?: (message: string) => void;
  /** A launch has begun, with this EEPROM content (null: blank). */
  onStarted?: (eeprom: Uint8Array | null) => void;
  /** The board was reset: the serial monitor starts again from nothing. */
  onBoardReset?: () => void;
}

/** A plain copy, which can cross to the worker. */
const plainDebug = (debug?: ArduinoDebugInfo) => debug && JSON.parse(JSON.stringify(debug)) as ArduinoDebugInfo;

/**
 * The page's handle on the simulation.
 *
 * The simulation itself (emulated processor, components, electricity) runs in a
 * Web Worker; this class forwards the gestures to it, receives what to display,
 * and plays the buzzers' sound, which only the page can do. One instance lasts
 * as long as the page: the worker keeps the EEPROM between two launches.
 */
export class ArduinoRuntime {
  private worker: Worker | null = null;
  /** Used only where a worker cannot be created: the simulation then shares the page's thread. */
  private fallback: RealtimeRunner | null = null;
  private decoder = new TextDecoder('utf-8');
  private readonly encoder = new TextEncoder();
  /**
   * Launches the simulation has not confirmed yet. Until it does, what arrives
   * was sent by the previous run and must not be taken for the new one's.
   */
  private pendingLaunches = 0;

  private audioCtx: AudioContext | null = null;
  private muted = false;
  /** Whose buzzers are heard: the simulation's, or those of a course shown from its recording. */
  private soundSource: 'simulation' | 'course' = 'simulation';
  private readonly voices = new Map<string, { oscillator: OscillatorNode; gain: GainNode }>();

  constructor(private readonly callbacks: RuntimeCallbacks) {}

  /**
   * Starts the compiled program (Intel HEX) on the montage. Must follow a user gesture, for the sound.
   * With `debug` it is run line by line: it stops before the first one.
   */
  start(montage: ArduinoMontage, hex: string, locale: 'fr' | 'en', debug?: ArduinoDebugInfo): void {
    this.decoder = new TextDecoder('utf-8');
    this.ensureAudio();
    // A plain copy: the montage the page holds is reactive and cannot cross to the worker.
    const plainMontage = JSON.parse(JSON.stringify(montage)) as ArduinoMontage;
    this.pendingLaunches++;
    this.send({ type: 'start', montage: plainMontage, hex, locale, debug: plainDebug(debug) });
  }

  /**
   * Starts the replay of a recorded run: the simulation follows `setTarget`
   * instead of real time and applies the gestures of the script.
   */
  startScripted(montage: ArduinoMontage, hex: string, locale: 'fr' | 'en', script: RunnerScript, debug?: ArduinoDebugInfo): void {
    this.decoder = new TextDecoder('utf-8');
    this.ensureAudio();
    const plainMontage = JSON.parse(JSON.stringify(montage)) as ArduinoMontage;
    this.pendingLaunches++;
    this.send({ type: 'start', montage: plainMontage, hex, locale, script, debug: plainDebug(debug) });
  }

  /** Replay: the point (number of resets, then cycle) the simulation must reach, and the gestures made there when the program is stopped at a line. */
  setTarget(epoch: number, cycles: number, gestures?: number): void {
    this.send({ type: 'target', epoch, cycles, gestures });
  }

  /**
   * Replay: the simulation leaves its script where it is and goes on in real
   * time, taking the visitor's gestures from here on. A program run line by
   * line (`trace`) stays at its line.
   */
  goLive(trace?: SimTrace): void {
    this.send({ type: 'live', trace: trace && { ...trace } });
  }

  /** A program run line by line: go to the next line, go on slowly, go on freely, or stop at the next line. */
  step(command: StepCommand): void {
    this.ensureAudio();
    this.send({ type: 'step', command });
  }

  /**
   * Chooses what the buzzers follow. With `course`, the simulation running
   * out of sight stays silent and `playSound` gives what to play.
   */
  setSoundSource(source: 'simulation' | 'course'): void {
    if (this.soundSource === source) return;
    this.soundSource = source;
    this.silence();
  }

  /** Plays the buzzers of a view taken from a course's recording; null silences them. */
  playSound(snapshot: SimulationSnapshot | null): void {
    if (this.soundSource !== 'course') return;
    this.ensureAudio();
    if (snapshot) this.updateSound(snapshot);
    else this.silence();
  }

  /** Silences the buzzers without stopping the simulation, e.g. while a course is paused. */
  setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) this.silence();
  }

  stop(): void {
    this.send({ type: 'stop' });
    this.silence();
  }

  /** The board's reset button. */
  resetBoard(): void {
    this.decoder = new TextDecoder('utf-8');
    this.send({ type: 'reset' });
  }

  pause(reason: 'hidden' | 'idle' | null = null): void {
    this.send({ type: 'pause', reason });
    this.silence();
  }

  resume(): void {
    this.ensureAudio();
    this.send({ type: 'resume' });
  }

  /** Forgets the EEPROM content: call it when another montage is opened. */
  clearEeprom(): void {
    this.send({ type: 'clear-eeprom' });
  }

  markUserInteraction(): void {
    this.send({ type: 'interaction' });
  }

  setButtonPressed(partId: string, pressed: boolean): void {
    this.send({ type: 'button', partId, pressed });
  }

  updateSensorOrDial(partId: string, patch: Record<string, number>): void {
    this.send({ type: 'sensor', partId, patch });
  }

  sendSerialInput(text: string): void {
    this.send({ type: 'serial', bytes: this.encoder.encode(text) });
  }

  /** Stops everything for good, when the page is left. */
  dispose(): void {
    this.silence();
    this.worker?.terminate();
    this.worker = null;
    this.fallback?.stop();
    this.fallback = null;
    void this.audioCtx?.close();
    this.audioCtx = null;
  }

  private send(request: SimRequest): void {
    if (!this.worker && !this.fallback) this.connect();
    if (this.worker) {
      this.worker.postMessage(request);
      return;
    }
    const runner = this.fallback;
    if (!runner) return;
    switch (request.type) {
      case 'start': runner.start(request); break;
      case 'target': runner.setTarget(request.epoch, request.cycles, request.gestures); break;
      case 'live': runner.goLive(request.trace); break;
      case 'step': runner.step(request.command); break;
      case 'stop': runner.stop(); break;
      case 'reset': runner.reset(); break;
      case 'pause': runner.pause(request.reason); break;
      case 'resume': runner.resume(); break;
      case 'clear-eeprom': runner.clearEeprom(); break;
      case 'interaction': runner.markInteraction(); break;
      case 'button': runner.setButtonPressed(request.partId, request.pressed); break;
      case 'sensor': runner.updateSensor(request.partId, request.patch); break;
      case 'serial': runner.serialWrite(request.bytes); break;
    }
  }

  private connect(): void {
    try {
      const worker = new SimWorker();
      worker.onmessage = (message: MessageEvent<SimEvent>) => this.receive(message.data);
      worker.onerror = (event) => {
        this.callbacks.onError?.(event.message || 'Simulation worker failed');
      };
      this.worker = worker;
    } catch {
      this.fallback = new RealtimeRunner({
        onSnapshot: snapshot => this.receive({ type: 'snapshot', snapshot }),
        onSerial: bytes => this.receive({ type: 'serial', bytes }),
        onAction: entry => this.receive({ type: 'action', entry }),
        onError: message => this.receive({ type: 'error', message }),
        onStarted: eeprom => this.receive({ type: 'started', eeprom }),
        onReset: () => this.receive({ type: 'reset' }),
      }, 8);
    }
  }

  private receive(event: SimEvent): void {
    if (event.type === 'started') {
      if (this.pendingLaunches > 0) this.pendingLaunches--;
      this.callbacks.onStarted?.(event.eeprom);
      return;
    }
    if (event.type === 'error') {
      this.callbacks.onError?.(event.message);
      return;
    }
    // Still the previous run speaking: its text, gestures and state are not the new run's.
    if (this.pendingLaunches > 0) return;
    switch (event.type) {
      case 'snapshot':
        if (this.soundSource === 'simulation') this.updateSound(event.snapshot);
        this.callbacks.onSnapshot(event.snapshot);
        break;
      case 'serial': {
        // A byte that is not valid UTF-8 comes out as the replacement character.
        const text = this.decoder.decode(event.bytes, { stream: true });
        if (text) this.callbacks.onSerialText(text);
        break;
      }
      case 'action':
        this.callbacks.onActionLog?.(event.entry);
        break;
      case 'reset':
        // The board restarted: what was printed before belongs to the previous execution.
        this.decoder = new TextDecoder('utf-8');
        this.callbacks.onBoardReset?.();
        break;
    }
  }

  // ------------------------------------------------------------------ Sound

  private ensureAudio(): void {
    if (typeof window === 'undefined') return;
    if (!this.audioCtx) {
      const AudioCtor = window.AudioContext
        || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return;
      this.audioCtx = new AudioCtor();
    }
    if (this.audioCtx.state === 'suspended') {
      this.audioCtx.resume().catch(() => {
        // The page was left before the browser allowed the sound.
      });
    }
  }

  /** One square wave per buzzer, at the frequency the simulation measured between its pins. */
  private updateSound(snapshot: SimulationSnapshot): void {
    const ctx = this.audioCtx;
    if (!ctx) return;
    const sounding = new Set<string>();
    if (snapshot.running && !snapshot.paused && !snapshot.trace?.held && !this.muted) {
      for (const [partId, visual] of Object.entries(snapshot.componentVisuals)) {
        const frequency = visual.frequency ?? 0;
        if (frequency <= 0) continue;
        sounding.add(partId);
        let voice = this.voices.get(partId);
        if (!voice) {
          const oscillator = ctx.createOscillator();
          const gain = ctx.createGain();
          oscillator.type = 'square';
          gain.gain.value = 0.05;
          oscillator.connect(gain);
          gain.connect(ctx.destination);
          oscillator.frequency.value = frequency;
          oscillator.start();
          voice = { oscillator, gain };
          this.voices.set(partId, voice);
        } else {
          voice.oscillator.frequency.setTargetAtTime(frequency, ctx.currentTime, 0.005);
        }
      }
    }
    for (const [partId, voice] of this.voices) {
      if (sounding.has(partId)) continue;
      this.stopVoice(voice);
      this.voices.delete(partId);
    }
  }

  private silence(): void {
    for (const voice of this.voices.values()) this.stopVoice(voice);
    this.voices.clear();
  }

  private stopVoice(voice: { oscillator: OscillatorNode; gain: GainNode }): void {
    try {
      voice.oscillator.stop();
      voice.oscillator.disconnect();
      voice.gain.disconnect();
    } catch {
      // Already stopped.
    }
  }
}
