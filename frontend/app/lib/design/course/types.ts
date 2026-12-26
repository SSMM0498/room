import type { DesignItem, DesignModel, DesignShapeKind, Vec3 } from '../../../types/design';
import type { CourseChapter, VoicePiece } from '../../arduino/course/types';
import type { DesignCheckpoint } from './checkpoints';
import type { DesignDesk } from './desk';

/**
 * A replayable course of the 3D workshop: what an instructor did to a model,
 * with the voice.
 *
 * It is built like a course of the Arduino workshop (`lib/arduino/course`): the
 * starting state, every change with the time it happened at, and the whole
 * state now and then to jump anywhere. It is simpler: nothing runs in a model,
 * so showing an instant never waits for anything.
 *
 * Every position is in the model's own millimetres, never in pixels of a
 * window: the course looks the same on another screen.
 */

export const DESIGN_COURSE_KIND = 'room-design-course';
export const DESIGN_COURSE_FORMAT = 1;

export type DesignTool = 'move' | 'rotate' | 'size' | 'measure';

/** Where the view is looked at from (`p`) and what it looks at (`t`). */
export interface DesignCamera { p: Vec3; t: Vec3 }

/**
 * Where the instructor's pointer is. In the scene: the point it touches (`p`).
 * Elsewhere, `on` names an element of the page (its `data-pointer`) and the
 * position is in pixels from its top left corner.
 */
export type DesignPointer = { p: Vec3 } | { on: string; x: number; y: number };

/** A shape, or the template `ref`, being brought from the list and not placed yet. */
export interface DesignDraft { kind: DesignShapeKind | 'template'; ref?: string; at: [number, number]; hole?: boolean }

/** The two ends of the ruler; one while the second is not clicked yet. */
export interface DesignMeasure { a: Vec3; b?: Vec3 }

/** Someone who takes part in a live besides its instructor. `n` picks their colour. */
export interface DesignPeer {
  name: string;
  n: number;
  pointer: DesignPointer | null;
}

export interface DesignUiState {
  /** The objects that are picked. */
  selection: string[];
  camera: DesignCamera | null;
  tool: DesignTool;
  pointer: DesignPointer | null;
  draft?: DesignDraft | null;
  measure?: DesignMeasure | null;
  /** The panels (see desk.ts). Absent in older recordings. */
  desk?: Partial<DesignDesk>;
  /** In a live, and in its replay: the other people taking part, by id. */
  peers?: Record<string, DesignPeer>;
}

/** Everything the workshop shows at one instant. */
export interface DesignCourseState {
  model: DesignModel;
  ui: DesignUiState;
}

/** Changes to the list of items of a model. */
export interface ModelPatch {
  /** Items added or changed. */
  s?: DesignItem[];
  /** Ids of the items removed. */
  d?: string[];
  /** Order of all items, given only when it changed. */
  o?: string[];
  /** Triangles that were not there yet, by name (see `meshes` of the model). */
  m?: Record<string, string>;
}

export type DesignEvent =
  | { t: number; a: 'model'; p: ModelPatch }
  | { t: number; a: 'ui:select'; p: { ids: string[] } }
  | { t: number; a: 'ui:camera'; p: DesignCamera }
  | { t: number; a: 'ui:tool'; p: { tool: DesignTool } }
  | { t: number; a: 'ui:pointer'; p: DesignPointer | null }
  | { t: number; a: 'ui:draft'; p: DesignDraft | null }
  | { t: number; a: 'ui:measure'; p: DesignMeasure | null }
  /** What changed in how the panels are set. */
  | { t: number; a: 'ui:desk'; p: Partial<DesignDesk> }
  /** A press of the mouse button, where the pointer is. Shown when it happens, and kept nowhere. */
  | { t: number; a: 'ui:click' }
  /** The name of what the instructor just did (group, align…). Shown, and kept nowhere. */
  | { t: number; a: 'ui:intent'; p: { k: DesignIntent } }
  /** In a live: someone else's pointer moved; null when they stop taking part. */
  | { t: number; a: 'ui:peer'; p: { id: string; peer: DesignPeer | null } };

export const DESIGN_INTENTS = ['add', 'delete', 'duplicate', 'group', 'ungroup', 'align', 'drop', 'undo', 'redo', 'hole', 'solid', 'opening', 'export'] as const;
export type DesignIntent = (typeof DESIGN_INTENTS)[number];

export interface DesignSnapshot {
  t: number;
  /** Number of events already applied when the snapshot was taken. */
  i: number;
  /** Without the triangles brought from files: they are read from the events (`designStateAt`). */
  state: DesignCourseState;
}

export interface DesignRecording {
  kind: typeof DESIGN_COURSE_KIND;
  format: typeof DESIGN_COURSE_FORMAT;
  /** Length in milliseconds. */
  duration: number;
  locale: 'fr' | 'en';
  initial: DesignCourseState;
  /** In the order they happened: `t` never decreases. */
  events: DesignEvent[];
  /** The complete state every 20 seconds and at each chapter, to jump without replaying everything. */
  snapshots: DesignSnapshot[];
  chapters: CourseChapter[];
  /** Where playback stops until the learner acts. */
  checkpoints?: DesignCheckpoint[];
  /** How the voice is laid out in its file (see the Arduino course). */
  voice?: VoicePiece[];
}
