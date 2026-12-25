import type { Manifold, ManifoldToplevel } from 'manifold-3d';
import type { DesignBox, DesignItem, DesignModel, Vec3 } from '~/types/design';
import { MAX_DESIGN_SIZE, MAX_MESH_TRIANGLES, MIN_DESIGN_SIZE } from '~/types/design';
import { decodeMesh, encodeMesh, weld } from './mesh';
import { childrenOf, topLevel } from './model';
import { flatBox, flatten, type Flat } from './outline';
import { templateOf } from './templates';
import { textOutlines } from './text';

/**
 * The geometry of a model: turns its items into solids, adds and digs them, and
 * measures the result. The solids are closed by construction (Manifold), which
 * is what a slicer needs.
 *
 * It works at once, on the page's own thread: a model is a few hundred simple
 * shapes, and a solid is only computed again when what it is made of changes.
 * Moving or turning an object costs nothing: its solid is kept in its own
 * frame, and placed by whoever shows it.
 */

/** Triangles, ready for a view or a file. Positions are x, y, z one after the other. */
export interface DesignMesh {
  positions: Float32Array;
  index: Uint32Array;
}

export interface BuiltItem extends DesignMesh {
  /** Changes when the geometry does, and only then. */
  key: string;
  /** In cubic millimetres. */
  volume: number;
  /** The room the solid takes in its own frame, or null when nothing is left of it. */
  box: DesignBox | null;
}

interface Cached {
  solid: Manifold;
  built?: BuiltItem;
  /** The last sweep it was used before. */
  age: number;
}

/** Sweeps a cached solid survives without being used: enough to undo and redo without computing again. */
const KEPT_SWEEPS = 40;

/** How many sides a circle of this diameter gets: a side under a millimetre, from 32 to `max`. */
export function sidesFor(diameter: number, max = 96): number {
  return Math.min(max, Math.max(32, Math.ceil((Math.PI * diameter) / 0.8 / 4) * 4));
}

export class DesignKernel {
  private readonly cache = new Map<string, Cached>();
  private sweeps = 0;
  /** Solids made on the way to an answer, freed once it is given. */
  private scrap: Array<{ delete: () => void }> = [];

  constructor(private readonly wasm: ManifoldToplevel) {}

  // ---------------------------------------------------------------- Keys

  /** What the geometry of an item depends on, its own place left out. */
  keyOf(model: DesignModel, item: DesignItem): string {
    if (item.kind === 'template') return JSON.stringify(['template', item.props?.ref ?? '']);
    if (item.kind === 'text') return JSON.stringify(['text', item.size, item.props?.text ?? '']);
    if (item.kind === 'sketch') return JSON.stringify(['sketch', item.size, item.props?.points ?? []]);
    // During a live, an object may arrive before its triangles.
    if (item.kind === 'mesh') return JSON.stringify(['mesh', item.size, item.props?.mesh ?? '', !!model.meshes?.[item.props?.mesh ?? '']]);
    if (item.kind !== 'group') return JSON.stringify([item.kind, item.size, item.props?.sides ?? 0, item.props?.wall ?? 0, item.props?.top ?? 0]);
    return JSON.stringify(['group', item.size, item.props?.base ?? item.size,
      childrenOf(model, item.id).map(child => [this.keyOf(model, child), child.pos, child.rot, !!child.hole])]);
  }

  // ---------------------------------------------------------------- Solids

  private keep<T extends { delete: () => void }>(solid: T): T {
    this.scrap.push(solid);
    return solid;
  }

  private done<T>(answer: T): T {
    for (const solid of this.scrap) solid.delete();
    this.scrap = [];
    return answer;
  }

  /** A solid without any volume. `cube(0)` is refused. */
  private get nothing(): Manifold {
    return this.wasm.Manifold.union([]);
  }

  /** A flat outline given a height, brought to the size of the item. */
  private raised(lines: Flat[][], item: DesignItem, anyTurn: boolean): Manifold {
    const { CrossSection, Manifold } = this.wasm;
    const box = flatBox(lines);
    if (!box) return this.nothing;
    const [w, h] = [box.max[0] - box.min[0], box.max[1] - box.min[1]];
    const placed = lines.map(line => line.map(([x, y]): Flat => [
      ((x - box.min[0]) / w - 0.5) * item.size[0], ((y - box.min[1]) / h - 0.5) * item.size[1],
    ]));
    let flat = this.keep(new CrossSection(placed));
    // Only what turns left is filled. A line drawn the other way, or that crosses itself, is filled too.
    if (anyTurn) flat = this.keep(flat.add(this.keep(new CrossSection(placed.map(line => line.slice().reverse())))));
    return flat.isEmpty() ? this.nothing : Manifold.extrude(flat, item.size[2], 0, 0, 1, true);
  }

  private brought(model: DesignModel, item: DesignItem): Manifold {
    const found = decodeMesh(model.meshes?.[item.props?.mesh ?? '']);
    if (!found) return this.nothing;
    try {
      const mesh = new this.wasm.Mesh({ numProp: 3, vertProperties: found.positions, triVerts: found.index });
      return this.keep(new this.wasm.Manifold(mesh)).scale(item.size);
    } catch {
      // Triangles that do not close a volume: made up by someone, an import never keeps them.
      return this.nothing;
    }
  }

  private shape(item: DesignItem): Manifold {
    const { Manifold } = this.wasm;
    const [sx, sy, sz] = item.size;
    const sides = item.props?.sides && item.props.sides >= 3 ? item.props.sides : 0;
    const round = sides || sidesFor(Math.max(sx, sy));
    switch (item.kind) {
      case 'cylinder':
        return this.keep(Manifold.cylinder(1, 0.5, 0.5, round, true)).scale([sx, sy, sz]);
      case 'cone':
        return this.keep(Manifold.cylinder(1, 0.5, 0.5 * Math.min(1, Math.max(0, item.props?.top ?? 0)), round, true)).scale([sx, sy, sz]);
      case 'sphere':
        return this.keep(Manifold.sphere(0.5, sidesFor(Math.max(sx, sy, sz), 64))).scale([sx, sy, sz]);
      case 'wedge': {
        // A right triangle seen from the front, as deep as the shape: a ramp that climbs towards +X.
        const side = this.keep(Manifold.extrude([[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5]], 1, 0, 0, 1, true));
        return this.keep(side.rotate([90, 0, 0])).scale([sx, sy, sz]);
      }
      case 'tube': {
        const outer = this.keep(Manifold.cylinder(1, 0.5, 0.5, round, true)).scale([sx, sy, sz]);
        const wall = item.props?.wall ?? 2;
        const inside: Vec3 = [sx - 2 * wall, sy - 2 * wall, sz + 2];
        if (inside[0] < MIN_DESIGN_SIZE || inside[1] < MIN_DESIGN_SIZE) return outer;
        const bore = this.keep(this.keep(Manifold.cylinder(1, 0.5, 0.5, round, true)).scale(inside));
        return this.keep(outer).subtract(bore);
      }
      case 'text':
        return this.raised(textOutlines(item.props?.text ?? ''), item, false);
      case 'sketch':
        return this.raised([flatten(item.props?.points ?? [])], item, true);
      default:
        return Manifold.cube([sx, sy, sz], true);
    }
  }

  /** Children added together, minus the holes. Only holes: the holes together. */
  private assemble(children: Array<{ solid: Manifold; hole: boolean }>): Manifold {
    const { Manifold } = this.wasm;
    const solids = children.filter(child => !child.hole).map(child => child.solid);
    const holes = children.filter(child => child.hole).map(child => child.solid);
    if (solids.length === 0) return Manifold.union(holes);
    const body = Manifold.union(solids);
    if (holes.length === 0) return body;
    return this.keep(body).subtract(this.keep(Manifold.union(holes)));
  }

  private compute(model: DesignModel, item: DesignItem): Manifold {
    if (item.kind === 'template') {
      const parts = templateOf(item.props?.ref)?.parts ?? [];
      const inside: DesignModel = { format: 1, unit: 'mm', items: parts };
      return this.assemble(parts.filter(part => !part.parent).map(part => ({ solid: this.placed(inside, part), hole: !!part.hole })));
    }
    if (item.kind === 'mesh') return this.brought(model, item);
    if (item.kind !== 'group') return this.shape(item);
    // The group before it is stretched is kept apart: pulling on a group does not add and dig again.
    const children = childrenOf(model, item.id);
    const bodyKey = JSON.stringify(['body', children.map(child => [this.keyOf(model, child), child.pos, child.rot, !!child.hole])]);
    let body = this.cache.get(bodyKey);
    if (!body) {
      body = { solid: this.assemble(children.map(child => ({ solid: this.placed(model, child), hole: !!child.hole }))), age: this.sweeps };
      this.cache.set(bodyKey, body);
    }
    body.age = this.sweeps;
    const base = item.props?.base ?? item.size;
    return body.solid.scale([item.size[0] / base[0], item.size[1] / base[1], item.size[2] / base[2]]);
  }

  private entry(model: DesignModel, item: DesignItem): Cached {
    const key = this.keyOf(model, item);
    let cached = this.cache.get(key);
    if (!cached) {
      cached = { solid: this.compute(model, item), age: this.sweeps };
      this.cache.set(key, cached);
    }
    cached.age = this.sweeps;
    return cached;
  }

  /** The solid of an item where it stands: in its group, or in the model. Freed with the answer. */
  private placed(model: DesignModel, item: DesignItem): Manifold {
    const local = this.entry(model, item).solid;
    return this.keep(this.keep(local.rotate(item.rot)).translate(item.pos));
  }

  private static boxOf(solid: Manifold): DesignBox | null {
    if (solid.isEmpty()) return null;
    const { min, max } = solid.boundingBox();
    return { min: [min[0], min[1], min[2]], max: [max[0], max[1], max[2]] };
  }

  private static meshOf(solid: Manifold): DesignMesh {
    if (solid.isEmpty()) return { positions: new Float32Array(0), index: new Uint32Array(0) };
    const mesh = solid.getMesh();
    if (mesh.numProp === 3) return { positions: mesh.vertProperties.slice(), index: mesh.triVerts.slice() };
    const count = mesh.vertProperties.length / mesh.numProp;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) positions.set(mesh.vertProperties.subarray(i * mesh.numProp, i * mesh.numProp + 3), i * 3);
    return { positions, index: mesh.triVerts.slice() };
  }

  // ---------------------------------------------------------------- Answers

  /** The triangles of an item in its own frame: turn it by `rot`, then move it by `pos`. */
  build(model: DesignModel, item: DesignItem): BuiltItem {
    const cached = this.entry(model, item);
    if (!cached.built) {
      const { solid } = cached;
      cached.built = {
        key: this.keyOf(model, item),
        ...DesignKernel.meshOf(solid),
        volume: solid.isEmpty() ? 0 : solid.volume(),
        box: DesignKernel.boxOf(solid),
      };
    }
    return this.done(cached.built);
  }

  /** The room an item takes where it stands, or null when nothing is left of it. */
  boxOf(model: DesignModel, item: DesignItem): DesignBox | null {
    return this.done(DesignKernel.boxOf(this.placed(model, item)));
  }

  /** The room each object of the model takes, by id. */
  boxes(model: DesignModel): Record<string, DesignBox> {
    const boxes: Record<string, DesignBox> = {};
    for (const item of topLevel(model)) {
      const box = this.boxOf(model, item);
      if (box) boxes[item.id] = box;
    }
    return boxes;
  }

  /**
   * The room these objects would take as one group: their solids together, minus
   * their holes. A hole that sticks out of the solids takes no room.
   */
  groupBox(model: DesignModel, items: DesignItem[]): DesignBox | null {
    const members = items.map(item => ({ solid: this.placed(model, item), hole: !!item.hole }));
    const made = DesignKernel.boxOf(this.keep(this.assemble(members)));
    return this.done(made);
  }

  /** What a printer would get: the solids of the model together. Holes left alone and templates are not part of it. */
  printable(model: DesignModel): (DesignMesh & { volume: number; box: DesignBox }) | null {
    const parts = topLevel(model).filter(item => !item.hole && item.kind !== 'template').map(item => this.placed(model, item));
    if (parts.length === 0) return this.done(null);
    const all = this.keep(this.wasm.Manifold.union(parts));
    const box = DesignKernel.boxOf(all);
    if (!box) return this.done(null);
    return this.done({ ...DesignKernel.meshOf(all), volume: all.volume(), box });
  }

  /** How much of two objects is in the same place, in cubic millimetres. */
  overlap(model: DesignModel, a: DesignItem, b: DesignItem): number {
    const shared = this.keep(this.placed(model, a).intersect(this.placed(model, b)));
    return this.done(shared.isEmpty() ? 0 : shared.volume());
  }

  /**
   * Makes a shape of the triangles of a file, given corner by corner. It is made
   * lighter when it has too many; `off` is then how far from the file it may be (mm).
   */
  bring(corners: Float32Array): { data: string; size: Vec3; off: number } | { problem: 'open' | 'too-large' | 'too-fine' } {
    const { Manifold, Mesh } = this.wasm;
    let solid: Manifold;
    try {
      const { positions, index } = weld(corners);
      // `merge`: corners that should be at the same place, and are not quite.
      solid = this.keep(new Manifold(new Mesh({ numProp: 3, vertProperties: positions, triVerts: index }).merge()));
      if (solid.isEmpty()) return this.done({ problem: 'open' });
      // A file whose triangles are inside out.
      if (solid.volume() <= 0) return this.done({ problem: 'open' });
    } catch {
      return this.done({ problem: 'open' });
    }
    const box = DesignKernel.boxOf(solid)!;
    const extent = [0, 1, 2].map(axis => box.max[axis]! - box.min[axis]!) as Vec3;
    if (extent.some(side => side > MAX_DESIGN_SIZE)) return this.done({ problem: 'too-large' });
    let off = 0;
    for (let tolerance = Math.max(...extent) / 20_000; solid.numTri() > MAX_MESH_TRIANGLES; tolerance *= 1.6) {
      if (tolerance > Math.max(...extent) / 50) return this.done({ problem: 'too-fine' });
      solid = this.keep(solid.simplify(tolerance));
      off = tolerance;
    }
    const lighter = DesignKernel.boxOf(solid);
    if (!lighter) return this.done({ problem: 'too-fine' });
    const size = [0, 1, 2].map(axis => Math.max(MIN_DESIGN_SIZE, lighter.max[axis]! - lighter.min[axis]!)) as Vec3;
    const middle = [0, 1, 2].map(axis => (lighter.max[axis]! + lighter.min[axis]!) / 2);
    const made = DesignKernel.meshOf(solid);
    const data = encodeMesh(made.positions.map((value, i) => (value - middle[i % 3]!) / size[i % 3]!), made.index);
    // Rounded to be kept: it must still close a volume.
    try {
      const kept = decodeMesh(data);
      if (!kept) return this.done({ problem: 'too-fine' });
      const again = this.keep(new Manifold(new Mesh({ numProp: 3, vertProperties: kept.positions, triVerts: kept.index })));
      if (again.isEmpty()) return this.done({ problem: 'too-fine' });
    } catch {
      return this.done({ problem: 'too-fine' });
    }
    return this.done({ data, size, off });
  }

  /**
   * Frees the solids that were not used for a while. To call once the model was
   * read after a change.
   */
  sweep(): void {
    this.sweeps++;
    for (const [key, cached] of this.cache) {
      if (this.sweeps - cached.age <= KEPT_SWEEPS) continue;
      cached.solid.delete();
      this.cache.delete(key);
    }
  }

  dispose(): void {
    for (const cached of this.cache.values()) cached.solid.delete();
    this.cache.clear();
  }
}

/** Starts the kernel. `wasmUrl` is where a browser finds the compiled library; Node reads it from the package. */
export async function loadKernel(wasmUrl?: string): Promise<DesignKernel> {
  const { default: Module } = await import('manifold-3d');
  const wasm = await Module(wasmUrl ? { locateFile: () => wasmUrl } : undefined);
  wasm.setup();
  return new DesignKernel(wasm);
}
