import type {
  ArduinoMontage,
  ArduinoPart,
  ArduinoPartType,
  ArduinoWire,
  CompileErrorItem,
  ComponentRuntimeVisual,
  ProblemItem,
  SimTrace,
  TraceVar,
} from '~/types/arduino';
import type { ArduinoDebugInfo } from '~~/shared/utils/arduino';
import type { CourseCheckpoint } from './checkpoints';
import type { CourseIntent } from './intents';
import type { SlideScope } from '~/lib/slides/expression';
import type { ShownSlide, Slide } from '~/lib/slides/format';

/**
 * A replayable course: what an instructor did in the workshop, with the voice.
 *
 * The recording holds the starting state and every action that changed it, each
 * with the time it happened at. Every position is in workbench or text
 * coordinates, never in pixels of a window.
 *
 * Of the simulation it holds two things. What it showed (lights, angles, the
 * display, the serial monitor), as dated changes: playback shows them as they
 * are, so jumping anywhere costs nothing. And what drove it (the compiled
 * program, the gestures with the processor cycle they were made at): enough to
 * compute the same simulation again, which is how a viewer takes it over in the
 * state it is in, and how what it showed can be rebuilt.
 */

export const COURSE_KIND = 'room-arduino-course';
/**
 * 2 added what the simulation showed (`sim:view`, `sim:out`). A recording in
 * format 1 has only what drove it: playback computes its simulation as it goes.
 */
export const COURSE_FORMAT = 2;
export type CourseFormat = 1 | 2;

/** A rectangle of the workbench, in its own units (pixels at zoom 1). */
export interface ViewRect {
  /** Centre of the visible area. */
  cx: number;
  cy: number;
  /** Size of the visible area. */
  w: number;
  h: number;
}

/**
 * Where the instructor's pointer is. On the workbench, in its coordinates. Elsewhere,
 * `on` names an element of the page (its `data-pointer`: a component of the list, the
 * program…) and the position is in pixels from its top left corner, so that it falls
 * on the same thing on another screen.
 */
export interface CoursePointer { x: number; y: number; on?: string }

/**
 * What the instructor is placing and has not placed yet: a wire being drawn
 * (its points, in workbench coordinates) or a component dragged from the list
 * (its position on the grid). It is only shown: the montage gets the wire or the
 * component once it is placed.
 */
export type CourseDraft =
  | { kind: 'wire'; color: string; pts: [number, number][] }
  | { kind: 'part'; type: ArduinoPartType; x: number; y: number };

/**
 * Someone who takes part in a live besides its instructor: a learner who was given
 * control, or who shares their montage. `n` picks their colour.
 */
export interface CoursePeer {
  name: string;
  n: number;
  pointer: CoursePointer | null;
  /** Their selection in the program. */
  sel?: [number, number] | null;
}

/** The search box of the program. */
export interface CourseFind { text: string; regex: boolean; word: boolean; case: boolean }

/** How the panels are set (see desk.ts). */
export interface CourseDesk {
  /** Size of the letters of the program. */
  font: number;
  /** The serial monitor follows what is printed. */
  auto: boolean;
  /** What is typed to be sent to the program, and how the line ends. */
  input: string;
  ending: 'none' | 'nl' | 'cr' | 'both';
  /** Where the serial monitor is scrolled, in lines from its top; -1 when it is at its end and follows. */
  out: number;
  /** Where the list of problems is scrolled, in pixels, and those whose raw message is open. */
  problems: number;
  raw: string[];
  /** The search, the opening and the scroll of the tray of components. */
  palette: string;
  tray: boolean;
  trayTop: number;
  /** The search in the program; null when its box is closed. */
  find: CourseFind | null;
  /** The panels put away: the program, and the problems with the monitor. */
  foldCode: boolean;
  foldBottom: boolean;
  /** Lines of the program whose block is folded. */
  folds: number[];
  /** On the workbench: the electrical state of the wires, the names of the pins, the hand. */
  nets: boolean;
  names: boolean;
  hand: boolean;
  /** The continuity tester and the pins it was put on; null when it is not used. */
  probe: { a: string | null; b: string | null } | null;
  /** The menu of a component or a wire, in workbench coordinates. */
  menu: { x: number; y: number; kind: 'part' | 'wire'; id: string } | null;
  /** The frame drawn to select, from corner to corner in workbench coordinates. */
  box: [number, number, number, number] | null;
  /** What the mouse is over on the workbench: `pin:…`, `wire:…` or `part:…`. */
  hover: string | null;
  /** In blocks: the C++ beside them and its scroll, the corner and zoom of the view, the category open (-1 for none). */
  cpp: boolean;
  cppTop: number;
  blocks: { x: number; y: number; s: number } | null;
  blocksTray: number;
  /** The slide shown, its step and its size, and the settings moved in it (see lib/slides). */
  slide: ShownSlide | null;
  slideVars: SlideScope;
}

/** The panel under the program. */
export type CourseTab = 'problems' | 'serial' | 'vars';

export interface CourseUiState {
  tab: CourseTab;
  /** Selected components and wires. */
  parts: string[];
  wires: string[];
  view: ViewRect | null;
  /** The instructor's pointer, or null when it is on nothing a course shows. */
  pointer: CoursePointer | null;
  /** What is being placed. Absent when nothing is, and in older recordings. */
  draft?: CourseDraft;
  /** Selection in the program: anchor and head, as offsets in the text. */
  sel: [number, number] | null;
  /** First visible line of the program. */
  top: number;
  /** The panels. Absent in older recordings. */
  desk?: Partial<CourseDesk>;
  /** In a live, and in its replay: the other people taking part, by id. */
  peers?: Record<string, CoursePeer>;
}

/** What the simulation shows at one instant. Numbers are rounded: this is a picture, not a measure. */
export interface SimView {
  ledL: boolean;
  ledTX: boolean;
  ledRX: boolean;
  /** Speed of the serial link, 0 until the program sets it. */
  baud: number;
  /** Voltage of each pin, by name. */
  volts: Record<string, number>;
  overload: Record<string, boolean>;
  /** What each component shows, by id. */
  parts: Record<string, ComponentRuntimeVisual>;
  problems: ProblemItem[];
  /** A program run line by line: where it is, and what its variables hold. */
  trace?: SimTrace;
  vars?: Record<string, TraceVar>;
}

/** What changed in a view. A map lists only the entries that changed; `null` removes one. */
export interface SimViewPatch {
  ledL?: boolean;
  ledTX?: boolean;
  ledRX?: boolean;
  baud?: number;
  volts?: Record<string, number | null>;
  /** Given whole when it changed. */
  overload?: Record<string, boolean>;
  parts?: Record<string, ComponentRuntimeVisual | null>;
  /** Given whole when it changed. */
  problems?: ProblemItem[];
  /** Given whole when it changed. */
  trace?: SimTrace;
  vars?: Record<string, TraceVar | null>;
}

export type CourseCompileState =
  | { ok: true; program: string; warnings: CompileErrorItem[] }
  | { ok: false; errors: CompileErrorItem[] };

/** Everything the workshop shows at one instant. */
export interface CourseState {
  montage: ArduinoMontage;
  ui: CourseUiState;
  /** Result of the last compilation, as listed in Problems. */
  compile: CourseCompileState | null;
  /**
   * The program being simulated, the push buttons held down and what the
   * simulation shows (format 2), or null when the simulation is stopped.
   */
  sim: { program: string; pressed: string[]; view?: SimView } | null;
  /**
   * The text in the serial monitor (format 2). It outlives a stop, as in the
   * workshop. The snapshots stored in a recording leave it out: see
   * `CourseSnapshot.outFrom`.
   */
  out?: string;
}

/** Changes to the list of components and wires. */
export interface CircuitPatch {
  /** Components added or changed. */
  ps?: ArduinoPart[];
  /** Ids of the components removed. */
  pd?: string[];
  /** Order of all components, given only when it changed. */
  po?: string[];
  ws?: ArduinoWire[];
  wd?: string[];
  wo?: string[];
}

/** One edit of the program: `d` characters removed at offset `o`, then `s` inserted there. */
export interface CodeEdit {
  o: number;
  d: number;
  s: string;
}

export type CourseEvent =
  | { t: number; a: 'circuit'; p: CircuitPatch }
  | { t: number; a: 'code'; p: CodeEdit }
  /** The program is edited as blocks: the whole block program and the mode, each time they change. */
  | { t: number; a: 'blocks'; p: { mode: 'text' | 'blocks'; blocks: unknown } }
  | { t: number; a: 'code:sel'; p: { a: number; h: number } }
  | { t: number; a: 'code:top'; p: { line: number } }
  | { t: number; a: 'ui:tab'; p: { tab: CourseTab } }
  | { t: number; a: 'ui:select'; p: { parts: string[]; wires: string[] } }
  | { t: number; a: 'ui:view'; p: ViewRect }
  | { t: number; a: 'ui:pointer'; p: CoursePointer | null }
  /** The panels: only what changed. */
  | { t: number; a: 'ui:desk'; p: Partial<CourseDesk> }
  | { t: number; a: 'ui:draft'; p: CourseDraft | null }
  /** A press of the mouse button, where the pointer is. Shown when it happens, and kept nowhere. */
  | { t: number; a: 'ui:click' }
  /** The name of what the instructor just did, when its result does not tell. Shown, and kept nowhere. */
  | { t: number; a: 'ui:intent'; p: { k: CourseIntent } }
  /** In a live: someone else's pointer or caret moved; null when they stop taking part. */
  | { t: number; a: 'ui:peer'; p: { id: string; peer: CoursePeer | null } }
  | { t: number; a: 'ui:serial-clear' }
  /** Null empties the list of problems, as when a chapter recorded again meets the next one. */
  | { t: number; a: 'compile'; p: CourseCompileState | null }
  /** The simulation starts. `eeprom` is the EEPROM content at that moment (base64), when not blank. */
  | { t: number; a: 'sim:start'; p: { program: string; eeprom?: string } }
  | { t: number; a: 'sim:stop' }
  /**
   * Gestures. `c` is the processor cycle the gesture was applied at: playback
   * applies it at the same cycle, which gives the same simulation.
   */
  | { t: number; a: 'sim:press' | 'sim:release'; c: number; p: { id: string } }
  | { t: number; a: 'sim:sensor'; c: number; p: { id: string; patch: Record<string, number> } }
  | { t: number; a: 'sim:serial'; c: number; p: { bytes: number[] } }
  /** The board's reset button: the cycle counter starts again from zero. */
  | { t: number; a: 'sim:reset'; c: number }
  /**
   * Where the simulation was at this time: `e` counts the resets since the start.
   * `h`: the program is stopped at a line, and stays at this cycle until the next report.
   */
  | { t: number; a: 'sim:clock'; c: number; e: number; h?: 1 }
  /** What the simulation shows changed. */
  | { t: number; a: 'sim:view'; p: SimViewPatch }
  /** The program printed this on the serial link. */
  | { t: number; a: 'sim:out'; p: { s: string } };

export interface CourseProgram {
  hex: string;
  flash: { used: number; max: number };
  ram: { used: number; max: number };
  /** Its lines and variables, when it is run line by line. */
  debug?: ArduinoDebugInfo;
}

export interface CourseSnapshot {
  t: number;
  /** Number of events already applied when the snapshot was taken. */
  i: number;
  state: CourseState;
  /**
   * The serial monitor's text is not copied into every snapshot: it is read
   * again from the events, starting at this index (the last time it was emptied).
   */
  outFrom?: number;
}

export interface CourseChapter {
  t: number;
  title: string;
  /**
   * An earlier chapter was recorded again and no longer ends as this one
   * begins: its author should record it again too. Shown to the author only.
   */
  stale?: boolean;
}

/**
 * One stretch of the voice. Once a chapter has been recorded again the audio
 * file holds several complete recordings one after the other: `o` and `l` say
 * which bytes to read, `from` where to start in them, and `at` and `d` when it
 * is heard in the course (milliseconds).
 */
export interface VoicePiece {
  o: number;
  l: number;
  from: number;
  at: number;
  d: number;
}

export interface CourseRecording {
  kind: typeof COURSE_KIND;
  format: CourseFormat;
  /** Length in milliseconds. */
  duration: number;
  /** Language of the course. */
  locale: 'fr' | 'en';
  initial: CourseState;
  /** In the order they happened: `t` never decreases. */
  events: CourseEvent[];
  /** The complete state every 20 seconds and at each chapter, to jump without replaying everything. */
  snapshots: CourseSnapshot[];
  chapters: CourseChapter[];
  /** The compiled programs the simulation ran, by id. */
  programs: Record<string, CourseProgram>;
  /** The slides shown, by id. Absent when there are none. */
  slides?: Record<string, Slide>;
  /** Where playback stops until the learner acts (see checkpoints.ts). Absent in older recordings. */
  checkpoints?: CourseCheckpoint[];
  /** How the voice is laid out in its file. Absent when the file is one recording, heard from the start. */
  voice?: VoicePiece[];
}

/** One gesture of a simulation run, in the form the simulation runner takes. */
export interface ScriptItem {
  /** Cycle to apply it at, counted from the last (re)start of the board. */
  c: number;
  kind: 'press' | 'release' | 'sensor' | 'serial' | 'reset';
  id?: string;
  patch?: Record<string, number>;
  bytes?: number[];
}

/** One run of the simulation inside a recording, from a launch to the next stop. */
export interface SimRun {
  /** Index of its `sim:start` event. */
  startIndex: number;
  startT: number;
  /** Time of the stop, or the end of the recording. */
  endT: number;
  program: string;
  /** The montage as it was at the launch. */
  montage: ArduinoMontage;
  eeprom: string | null;
  items: ScriptItem[];
  /** When each of the items was done, in the course. */
  times: number[];
  /** Where the simulation was, over time: `e` is the number of resets so far. */
  clock: Array<{ t: number; e: number; c: number; h?: 1 }>;
}
