/** The tutor: what the pages ask it, and what the server sends back. */

/** Questions an account may ask per day. Asking for more help on one is not counted. */
export const TUTOR_DAILY_QUESTIONS = 5;
export const TUTOR_MAX_QUESTION = 1000;

/** How much help is given: 1, a lead; 2, the exact place; 3, the solution. */
export type TutorLevel = 1 | 2 | 3;

export interface TutorStatus {
  /** False when no model is set up: the pages then show nothing of the tutor. */
  enabled: boolean;
  /** The answers are written in advance (server/utils/tutor-demo.ts). */
  demo: boolean;
  /** Questions left today; null for a visitor. */
  remaining: number | null;
}

/** Something of the school that can be opened. */
export interface TutorContent {
  /** How the model names it. */
  ref: string;
  type: 'course' | 'path' | 'montage' | 'example' | 'product';
  title: string;
  /** Address of the page, without the language. */
  to: string;
}

/** The exercise the learner is stopped at. */
export interface TutorCheckpoint {
  title: string;
  instruction: string;
  /** What the last check found missing. */
  missing: string[];
}

export interface TutorRequest {
  question?: string;
  /** Names the conversation. */
  thread: string;
  /** More help on this exchange, at `level`: the question is then the same. */
  after?: string;
  level?: TutorLevel;
  /** An error to explain: the solution is given at once. */
  explain?: boolean;
  locale: 'fr' | 'en';
  /** What is in the Arduino workshop. */
  montage?: unknown;
  checkpoint?: TutorCheckpoint;
}

export type TutorEvent =
  | { type: 'start'; id: string; level: TutorLevel; remaining: number }
  | { type: 'text'; delta: string }
  | { type: 'contents'; contents: TutorContent[] }
  | { type: 'show'; parts: string[]; wires: string[]; line?: number }
  | { type: 'fix'; line: number; before: string; after: string }
  | { type: 'done' }
  /** The answer stopped on the way; the question is given back. */
  | { type: 'cut'; remaining: number };
