import type { ActionLogEntry, ArduinoMontage, SimulationSnapshot } from '~/types/arduino';
import type { RunnerScript } from './runner';

/** Messages the page sends to the simulation worker. */
export type SimRequest =
  | { type: 'start'; montage: ArduinoMontage; hex: string; locale: 'fr' | 'en'; script?: RunnerScript }
  /** Replay of a course: where the simulation must be now. */
  | { type: 'target'; epoch: number; cycles: number }
  /** Replay of a course: the simulation leaves its script and goes on in real time, for the viewer. */
  | { type: 'live' }
  | { type: 'stop' }
  | { type: 'reset' }
  | { type: 'pause'; reason: 'hidden' | 'idle' | null }
  | { type: 'resume' }
  | { type: 'clear-eeprom' }
  | { type: 'interaction' }
  | { type: 'button'; partId: string; pressed: boolean }
  | { type: 'sensor'; partId: string; patch: Record<string, number> }
  | { type: 'serial'; bytes: Uint8Array };

/** Messages the simulation worker sends back. */
export type SimEvent =
  | { type: 'snapshot'; snapshot: SimulationSnapshot }
  | { type: 'serial'; bytes: Uint8Array }
  | { type: 'action'; entry: ActionLogEntry }
  /** A launch has begun, with this EEPROM content (null: blank). */
  | { type: 'started'; eeprom: Uint8Array | null }
  | { type: 'reset' }
  | { type: 'error'; message: string };
