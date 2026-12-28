import type { PublicUser } from '#shared/types/school';
import type { CourseEvent, CoursePointer, CourseProgram, CourseState } from '../course/types';
import type { Slide } from '~/lib/slides/format';
import type { MontageStep } from './merge';

/**
 * What the browsers and the server say to each other during a live
 * (`/api/live/<id>/socket`). Every message is JSON, except the instructor's
 * voice, sent as binary (voice.ts).
 */

/** Something done to someone else's workshop. Its owner applies it. */
export type LiveOp =
  | { k: 'step'; step: MontageStep }
  | { k: 'run' } | { k: 'stop' } | { k: 'resume' } | { k: 'reset' } | { k: 'serial-clear' }
  | { k: 'press'; id: string; down: boolean }
  | { k: 'sensor'; id: string; patch: Record<string, number> }
  | { k: 'serial'; text: string };

/** The pointer and the selection in the program of someone who takes part. */
export interface LiveTouch { pointer: CoursePointer | null; sel: [number, number] | null }

export interface LiveStage { state: CourseState; programs: Record<string, CourseProgram>; rev: number; /** The slide shown, and the one before. */ slides?: Slide[] }

export interface LivePerson {
  id: string;
  user: PublicUser;
  /** They asked for the floor. */
  hand: boolean;
  /** They may change the instructor's montage. */
  control: boolean;
  /** Their screen is too small for the workshop: they can only watch. */
  small: boolean;
  /** The colour of their pointer, from 1; 0 until they take part. */
  n: number;
}

export interface LiveMessage { id: string; from: PublicUser; host: boolean; text: string; at: number }

/** The room as everyone sees it. */
export interface LiveRoomView {
  /** Signed-in learners. Visitors are only counted. */
  people: LivePerson[];
  viewers: number;
  /** The learner whose montage is shown, and the one who was asked for theirs. */
  sharing: string | null;
  asked: string | null;
  paused: boolean;
  /** The instructor's connection was lost: the room waits for them. */
  hostAway: boolean;
}

/** What the messages carry, which depends on the workshop the live takes place in. */
export interface LiveKinds { op: unknown; stage: unknown; event: { t: number }; touch: unknown }
export interface ArduinoLive extends LiveKinds { op: LiveOp; stage: LiveStage; event: CourseEvent; touch: LiveTouch }

export type ToServer<K extends LiveKinds = ArduinoLive> =
  /** Instructor: the workshop as it is, when the live starts or after a lost connection. */
  | { m: 'open'; stage: K['stage'] }
  /** Owner of a montage: what happened; `ack` says whose step it comes from. */
  | { m: 'ev'; events: K['event'][]; ack?: string }
  | { m: 'prog'; id: string; program: CourseProgram }
  /** Instructor: a slide, each time it is about to be shown. */
  | { m: 'slide'; slide: Slide }
  /** A learner's montage, once they agreed to share it. */
  | { m: 'share'; stage: K['stage'] }
  | { m: 'share-no' }
  | { m: 'op'; op: K['op'] }
  | { m: 'touch'; touch: K['touch'] }
  | { m: 'say'; text: string }
  | { m: 'hand'; up: boolean }
  /** Is anyone there? Asked every few seconds: a dead network does not always close the connection. */
  | { m: 'ping' }
  | { m: 'small'; on: boolean }
  /** Instructor only. */
  | { m: 'control'; to: string; on: boolean }
  | { m: 'ask-share'; to: string }
  | { m: 'share-stop' }
  | { m: 'unsay'; id: string }
  | { m: 'expel'; to: string }
  | { m: 'pause'; on: boolean };

export type FromServer<K extends LiveKinds = ArduinoLive> =
  | { m: 'hello'; you: string | null; host: boolean; title: string; author: PublicUser; messages: LiveMessage[]; room: LiveRoomView; stage: K['stage'] | null }
  | { m: 'open'; stage: K['stage'] }
  | { m: 'ev'; events: K['event'][]; ack?: string }
  | { m: 'prog'; id: string; program: CourseProgram }
  | { m: 'slide'; slide: Slide }
  | { m: 'room'; room: LiveRoomView }
  | { m: 'say'; message: LiveMessage }
  | { m: 'unsay'; id: string }
  | { m: 'op'; from: string; op: K['op'] }
  | { m: 'touch'; from: string; name: string; n: number; touch: K['touch'] }
  /** To the instructor: the montage a learner shares, then what happens to it. */
  | { m: 'share'; from: string; stage: K['stage'] }
  | { m: 'share-ev'; events: K['event'][]; ack?: string }
  | { m: 'share-prog'; id: string; program: CourseProgram }
  | { m: 'pong' }
  | { m: 'error'; code: 'too-fast' | 'full' }
  /** What was sent could not be taken: a workshop or a change that is too big, most often. After `ev`, the whole workshop is expected again. */
  | { m: 'error'; code: 'refused'; what: 'open' | 'share' | 'op' | 'ev' }
  | { m: 'end'; reason: 'finished' | 'stopped' | 'expelled' | 'replaced' | 'suspended' };

/** What one message may weigh, from the instructor and from a learner. */
export const MAX_HOST_BYTES = 4_000_000;
export const MAX_GUEST_BYTES = 1_000_000;
/** The compiled programs a room keeps: an event only ever names one of the last. */
export const MAX_PROGRAMS = 10;

/** The last programs, and the ones the workshop shows or runs. */
export function recentPrograms(programs: Record<string, CourseProgram>, state: CourseState): Record<string, CourseProgram> {
  const used = [state.sim?.program, state.compile?.ok ? state.compile.program : undefined];
  const ids = Object.keys(programs);
  return Object.fromEntries(ids.filter((id, index) => index >= ids.length - MAX_PROGRAMS || used.includes(id)).map(id => [id, programs[id]!]));
}

/** The slides a room keeps for those who join. */
export const LIVE_SLIDES = 2;

/** How many learners may have control at once, and people in a room. */
export const MAX_CONTROL = 3;
export const MAX_PEOPLE = 200;
export const MAX_MESSAGE_CHARS = 500;
/** The instructor may come back this long after losing the connection; the live then ends. */
export const HOST_GRACE_MS = 60_000;
/** A connection from which nothing came for this long is dead: a browser asks every few seconds, or every minute when its tab is hidden. */
export const SILENCE_MS = 90_000;
/** Samples in a packet of the voice. */
export const VOICE_PACKET = 640;
/** Bytes in a packet: first sample (2), step (1), always zero (1), then two samples a byte. */
export const VOICE_BYTES = 4 + VOICE_PACKET / 2;
