import type { DesignItem, SketchPoint, Vec3 } from '../../types/design';
import { rotate, rotationOf, tidyItem } from './model';

/**
 * Flat outlines, the base of sketches and letters: a closed line that goes from
 * point to point. A point marked 1 is not on the line, it pulls it into a curve
 * (as in a TrueType font: between two of them, the line passes halfway).
 */

export type Flat = [number, number];

/** Straight pieces a curve is made of. */
const CURVE_STEPS = 12;

const halfway = (a: SketchPoint, b: SketchPoint): Flat => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

/** The outline as straight pieces only. */
export function flatten(points: readonly SketchPoint[], steps = CURVE_STEPS): Flat[] {
  const count = points.length;
  if (count === 0) return [];
  const line: Flat[] = [];
  const firstOn = points.findIndex(point => !point[2]);
  // Only curves: it starts halfway between two of the points that pull it.
  let at: Flat = firstOn === -1 ? halfway(points[count - 1]!, points[0]!) : [points[firstOn]![0], points[firstOn]![1]];
  line.push(at);
  for (let i = 1; i <= count; i++) {
    const point = points[(firstOn + i + count) % count]!;
    if (!point[2]) {
      at = [point[0], point[1]];
      line.push(at);
      continue;
    }
    // For an outline of curves alone, `firstOn` is -1: the points are read from the first one.
    const next = points[(firstOn + i + 1 + count) % count]!;
    const end: Flat = next[2] ? halfway(point, next) : [next[0], next[1]];
    const from = at;
    for (let step = 1; step <= steps; step++) {
      const t = step / steps;
      const u = 1 - t;
      line.push([u * u * from[0] + 2 * u * t * point[0] + t * t * end[0], u * u * from[1] + 2 * u * t * point[1] + t * t * end[1]]);
    }
    at = end;
  }
  return line.filter((point, index) => {
    const before = line[(index + line.length - 1) % line.length]!;
    return line.length === 1 || Math.hypot(point[0] - before[0], point[1] - before[1]) > 1e-9;
  });
}

export function flatBox(lines: readonly Flat[][]): { min: Flat; max: Flat } | null {
  const min: Flat = [Infinity, Infinity];
  const max: Flat = [-Infinity, -Infinity];
  for (const line of lines) {
    for (const [x, y] of line) {
      min[0] = Math.min(min[0], x);
      min[1] = Math.min(min[1], y);
      max[0] = Math.max(max[0], x);
      max[1] = Math.max(max[1], y);
    }
  }
  return min[0] < max[0] && min[1] < max[1] ? { min, max } : null;
}

// ------------------------------------------------------------------ Sketches

/** The points of a sketch in millimetres, from the centre of the object. */
export function sketchPoints(item: DesignItem): SketchPoint[] {
  return (item.props?.points ?? []).map(([x, y, curve]) => {
    const [mx, my] = [Math.round(x * item.size[0] * 100) / 100, Math.round(y * item.size[1] * 100) / 100];
    return curve ? [mx, my, 1] : [mx, my];
  });
}

/**
 * Gives a sketch these points, in millimetres from its centre as it is now. Its
 * size and its centre follow, so that what was not changed does not move.
 * Returns where the new centre is, or null when the outline has no surface.
 */
export function setSketch(item: DesignItem, points: readonly SketchPoint[]): Flat | null {
  const box = points.length >= 3 ? flatBox([flatten(points)]) : null;
  if (!box) return null;
  const size: Flat = [box.max[0] - box.min[0], box.max[1] - box.min[1]];
  const centre: Flat = [(box.min[0] + box.max[0]) / 2, (box.min[1] + box.max[1]) / 2];
  const share = (value: number, axis: 0 | 1) => Math.round((value - centre[axis]) / size[axis] * 1e6) / 1e6;
  item.props = { ...item.props, points: points.map(([x, y, curve]) => (curve ? [share(x, 0), share(y, 1), 1] : [share(x, 0), share(y, 1)])) };
  item.size = [size[0], size[1], item.size[2]];
  const moved = rotate(rotationOf(item.rot), [centre[0], centre[1], 0]);
  item.pos = [item.pos[0] + moved[0], item.pos[1] + moved[1], item.pos[2] + moved[2]] as Vec3;
  tidyItem(item);
  return centre;
}
