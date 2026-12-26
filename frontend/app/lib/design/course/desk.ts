import { MAX_SKETCH_POINTS, type SketchPoint } from '../../../types/design';

/**
 * How the instructor set the panels of the 3D workshop: what is folded, the
 * tray, the choices for the next shape, the outline being drawn. It changes
 * nothing in the model, but a learner must see it to follow.
 */

/** The panel where an outline is drawn. */
export interface DesignSketchDesk {
  points: SketchPoint[];
  picked: number | null;
  /** Drawn again from nothing: the outline is not closed yet. */
  drawing: boolean;
  refused: boolean;
  view: { x: number; y: number; half: number };
}

export interface DesignDesk {
  /** The panels put away. */
  foldObjects: boolean;
  foldProps: boolean;
  /** The tray of shapes and its scroll, then the scrolls of the objects and of the properties. */
  tray: boolean;
  trayTop: number;
  objectsTop: number;
  propsTop: number;
  /** The step of the moves, and whether the next shape digs. */
  snap: '5' | '1' | '0.5' | '0.1';
  hole: boolean;
  /** The choices of alignment are open. */
  align: boolean;
  sketch: DesignSketchDesk | null;
}

export const DEFAULT_DESIGN_DESK: DesignDesk = {
  foldObjects: false, foldProps: false, tray: false, trayTop: 0, objectsTop: 0, propsTop: 0, snap: '1', hole: false, align: false, sketch: null,
};

/** Those that change many times a second. */
export const DESIGN_SCROLL_KEYS = new Set<keyof DesignDesk>(['trayTop', 'objectsTop', 'propsTop', 'sketch']);

const isFlag = (value: unknown) => typeof value === 'boolean';
const isNumber = (value: unknown, max = 1e6): value is number => typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= max;
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

const isSketch = (value: unknown) => value === null || (isObject(value)
  && Array.isArray(value.points) && value.points.length <= MAX_SKETCH_POINTS
  && value.points.every(point => Array.isArray(point) && (point.length === 2 || (point.length === 3 && point[2] === 1)) && isNumber(point[0]) && isNumber(point[1]))
  && (value.picked === null || (Number.isInteger(value.picked) && isNumber(value.picked, MAX_SKETCH_POINTS)))
  && isFlag(value.drawing) && isFlag(value.refused)
  && isObject(value.view) && isNumber(value.view.x) && isNumber(value.view.y) && isNumber(value.view.half, 1e4) && value.view.half > 0);

const CHECKS: { [K in keyof DesignDesk]: (value: unknown) => boolean } = {
  foldObjects: isFlag,
  foldProps: isFlag,
  tray: isFlag,
  trayTop: value => isNumber(value),
  objectsTop: value => isNumber(value),
  propsTop: value => isNumber(value),
  snap: value => ['5', '1', '0.5', '0.1'].includes(value as string),
  hole: isFlag,
  align: isFlag,
  sketch: isSketch,
};

/** What a document says of the panels, without what is not well formed. */
export function cleanDesignDesk(value: unknown): Partial<DesignDesk> {
  if (!isObject(value)) return {};
  return Object.fromEntries(Object.entries(CHECKS).filter(([key, ok]) => Object.hasOwn(value, key) && ok(value[key])).map(([key]) => [key, value[key]]));
}

/** Every entry is known and well formed. */
export function designDeskOk(value: unknown): boolean {
  return isObject(value) && Object.keys(cleanDesignDesk(value)).length === Object.keys(value).length;
}

/** What changed, or null. */
export function diffDesignDesk(before: Partial<DesignDesk>, after: DesignDesk): Partial<DesignDesk> | null {
  const changed = (Object.keys(DEFAULT_DESIGN_DESK) as (keyof DesignDesk)[]).filter(key => JSON.stringify(before[key]) !== JSON.stringify(after[key]));
  return changed.length > 0 ? JSON.parse(JSON.stringify(Object.fromEntries(changed.map(key => [key, after[key]])))) as Partial<DesignDesk> : null;
}
