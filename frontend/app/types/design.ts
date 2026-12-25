/**
 * The document of the 3D workshop: a part to print, made of shapes that are
 * added together or dug into one another. Lengths are millimetres, angles
 * degrees, and Z points up from the workplane (z = 0).
 */

export type Vec3 = [number, number, number];

/** The shapes of the list. */
export type DesignShapeKind = 'box' | 'cylinder' | 'sphere' | 'cone' | 'wedge' | 'tube';
/**
 * `group`: its children added together, minus those that are holes.
 * `template`: an electronic part at its real size, shown and never printed.
 */
export type DesignItemKind = DesignShapeKind | 'group' | 'template';

export interface DesignItemProps {
  /** Cylinder, cone and tube: number of sides, 0 for round. */
  sides?: number;
  /** Tube: thickness of its wall. */
  wall?: number;
  /** Cone: width of its top, from 0 (a point) to 1 (a cylinder). */
  top?: number;
  /** Template: which part (see `lib/design/templates.ts`). */
  ref?: string;
  /** Group: its size when it was made. `size / base` is how much it was stretched since. */
  base?: Vec3;
}

export interface DesignItem {
  id: string;
  kind: DesignItemKind;
  name?: string;
  /** The group it belongs to. Its position and rotation are then given inside that group. */
  parent?: string;
  /** Digs into the group instead of adding to it. Alone, it is shown and never printed. */
  hole?: boolean;
  /** Its extent along its own X, Y and Z, before it is turned. */
  size: Vec3;
  /** Its centre. */
  pos: Vec3;
  /** Turned around the X axis, then Y, then Z. */
  rot: Vec3;
  color?: string;
  /** Cannot be moved, turned, resized or deleted until unlocked. */
  locked?: boolean;
  props?: DesignItemProps;
}

export interface DesignModel {
  format: 1;
  unit: 'mm';
  items: DesignItem[];
}

/** A box aligned with the axes. */
export interface DesignBox {
  min: Vec3;
  max: Vec3;
}

export const DESIGN_KINDS: readonly DesignItemKind[] = ['box', 'cylinder', 'sphere', 'cone', 'wedge', 'tube', 'group', 'template'];
export const MAX_DESIGN_ITEMS = 500;
/** Smallest and largest size of anything, and how far from the origin it may be. */
export const MIN_DESIGN_SIZE = 0.1;
export const MAX_DESIGN_SIZE = 1000;
export const MAX_DESIGN_DISTANCE = 2000;
/** Groups inside groups, at most this deep. */
export const MAX_DESIGN_DEPTH = 6;
export const DESIGN_COLORS = ['#3b82f6', '#ef4444', '#22c55e', '#f59e0b', '#a855f7', '#14b8a6', '#f97316', '#64748b', '#e5e7eb', '#1f2937'] as const;
