import { beforeAll, describe, expect, it } from 'vitest';
import type { DesignModel, SketchPoint, Vec3 } from '~/types/design';
import { MAX_MESH_TRIANGLES } from '~/types/design';
import { checkDesignRecording } from '~/lib/design/course/check';
import { DesignRecorder } from '~/lib/design/course/recorder';
import { applyModelPatch, clone, designStateAt, diffModel } from '~/lib/design/course/state';
import { toStl } from '~/lib/design/export';
import { DesignKernel, loadKernel } from '~/lib/design/kernel';
import { checkDesignOp } from '~/lib/design/live/check';
import { decodeMesh, encodeMesh, meshName, readStl, weld } from '~/lib/design/mesh';
import { addMesh, addShape, checkModel, emptyModel, groupItems, removeItems, SHAPES } from '~/lib/design/model';
import { flatBox, flatten, setSketch, sketchPoints } from '~/lib/design/outline';
import { TEMPLATE_REFS } from '~/lib/design/templates';
import { setText, textOutlines } from '~/lib/design/text';

let kernel: DesignKernel;
beforeAll(async () => { kernel = await loadKernel(); });

const read = (model: unknown) => checkModel(JSON.parse(JSON.stringify(model)), TEMPLATE_REFS);
const stlOf = (model: DesignModel) => toStl(kernel.printable(model)!);
const sides = (model: DesignModel) => {
  const { box } = kernel.printable(model)!;
  return [0, 1, 2].map(axis => Math.round((box.max[axis]! - box.min[axis]!) * 100) / 100);
};

describe('text', () => {
  it('fills the size of its object, and digs the inside of the letters', () => {
    const model = emptyModel();
    const item = addShape(model, 'text', [0, 0]);
    expect(sides(model)).toEqual(item.size);
    // An O is a ring: with its hole filled it would take almost all of its box.
    setText(item, 'O');
    const { volume } = kernel.printable(model)!;
    expect(volume).toBeGreaterThan(0);
    expect(volume / (item.size[0] * item.size[1] * item.size[2])).toBeLessThan(0.75);
  });

  it('starts with letters that are not stretched, and keeps their size when it changes', () => {
    const shape = SHAPES.find(one => one.kind === 'text')!;
    const box = flatBox(textOutlines('rOOm'))!;
    const ratio = (box.max[0] - box.min[0]) / (box.max[1] - box.min[1]);
    expect(shape.size[0] / shape.size[1]).toBeCloseTo(ratio, 1);
    const model = emptyModel();
    const item = addShape(model, 'text', [0, 0]);
    setText(item, 'OO');
    const two = item.size[0];
    setText(item, 'OOO');
    expect(item.size[0]).toBeGreaterThan(two * 1.4);
  });

  it('writes every kind of character, one it does not know included', () => {
    for (const text of ['Éàçœ€Ω', '5V → GND', '漢', '%&@#', 'i.:;!']) {
      const model = emptyModel();
      setText(addShape(model, 'text', [0, 0]), text);
      expect(kernel.printable(model)!.volume, text).toBeGreaterThan(0);
    }
  });

  it('engraves a part when it is a hole', () => {
    const model = emptyModel();
    const box = addShape(model, 'box', [0, 0]);
    box.size = [60, 20, 5];
    box.pos = [0, 0, 2.5];
    const text = addShape(model, 'text', [0, 0], true);
    text.pos = [0, 0, 5];
    groupItems(model, [box.id, text.id], kernel.groupBox(model, [box, text])!);
    const { volume } = kernel.printable(model)!;
    expect(volume).toBeLessThan(6000);
    expect(volume).toBeGreaterThan(5000);
  });

  it('refuses what is not a line of text', () => {
    for (const text of ['', '   ', 'a\nb', 'x'.repeat(61), 5, null]) {
      const model = emptyModel();
      addShape(model, 'text', [0, 0]).props = { text: text as string };
      expect(read(model), String(text)).toHaveProperty('problem');
    }
  });
});

describe('sketch', () => {
  const square: SketchPoint[] = [[0, 0], [10, 0], [10, 10], [0, 10]];

  it('raises its outline, whichever way it was drawn', () => {
    for (const points of [square, square.slice().reverse()]) {
      const model = emptyModel();
      const item = addShape(model, 'sketch', [0, 0]);
      setSketch(item, points);
      expect(item.size).toEqual([10, 10, 10]);
      expect(kernel.printable(model)!.volume).toBeCloseTo(1000, 1);
    }
  });

  it('does not move what was not changed', () => {
    const model = emptyModel();
    const item = addShape(model, 'sketch', [0, 0]);
    setSketch(item, square);
    const left = item.pos[0] - item.size[0] / 2;
    const points = sketchPoints(item);
    points[1] = [points[1]![0] + 10, points[1]![1]];
    setSketch(item, points);
    expect(item.size[0]).toBe(20);
    expect(item.pos[0] - item.size[0] / 2).toBeCloseTo(left, 2);
  });

  it('gives back the points it was given', () => {
    const item = addShape(emptyModel(), 'sketch', [0, 0]);
    setSketch(item, [[-5, -5], [5, -5], [5, 5], [-5, 5]]);
    expect(sketchPoints(item)).toEqual([[-5, -5], [5, -5], [5, 5], [-5, 5]]);
  });

  it('draws curves', () => {
    // Four points that pull, and none on the line: close to a disc.
    const line = flatten([[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]]);
    for (const [x, y] of line) {
      expect(Math.hypot(x, y)).toBeGreaterThan(0.99);
      expect(Math.hypot(x, y)).toBeLessThan(1.07);
    }
    const box = flatBox([line])!;
    expect(box.max[0]).toBeCloseTo(1, 5);
    // One curve on a square: the line reaches half of the way to the point that pulls.
    const bump = flatBox([flatten([[0, 0], [10, 0], [10, 10], [5, 20, 1], [0, 10]])])!;
    expect(bump.max[1]).toBeCloseTo(15, 5);
  });

  it('accepts lines that cross, and refuses an outline without surface', () => {
    const model = emptyModel();
    const item = addShape(model, 'sketch', [0, 0]);
    setSketch(item, [[0, 0], [10, 10], [10, 0], [0, 10]]);
    expect(kernel.printable(model)!.volume).toBeCloseTo(500, 0);
    expect(setSketch(item, [[0, 0], [5, 0], [10, 0]])).toBeNull();
    expect(setSketch(item, [[0, 0], [5, 5]])).toBeNull();
  });

  it('refuses points that are not points', () => {
    for (const points of [[], [[0, 0], [1, 1]], [[0, 0], [1, 0], [1, '1']], [[0, 0], [1, 0], [1, 99]], [[0, 0], [1, 0], [1, 1, 2]], Array(201).fill([0, 0])]) {
      const model = emptyModel();
      addShape(model, 'sketch', [0, 0]).props = { points: points as SketchPoint[] };
      expect(read(model)).toHaveProperty('problem');
    }
  });
});

describe('a file brought in', () => {
  const ball = (size = 20) => {
    const model = emptyModel();
    addShape(model, 'sphere', [0, 0]).size = [size, size, size];
    return model;
  };
  const bring = (bytes: Uint8Array) => {
    const made = kernel.bring(readStl(bytes)!);
    if ('problem' in made) throw new Error(made.problem);
    return made;
  };
  const text = (corners: Float32Array) => {
    let out = 'solid part\n';
    for (let t = 0; t < corners.length; t += 9) {
      out += 'facet normal 0 0 0\nouter loop\n';
      for (let c = 0; c < 9; c += 3) out += `vertex ${corners[t + c]} ${corners[t + c + 1]} ${corners[t + c + 2]}\n`;
      out += 'endloop\nendfacet\n';
    }
    return new TextEncoder().encode(`${out}endsolid part\n`);
  };

  it('gives back the part that was exported, binary or text', () => {
    const source = emptyModel();
    const box = addShape(source, 'box', [0, 0]);
    box.size = [40, 20, 10];
    const hole = addShape(source, 'cylinder', [0, 0], true);
    hole.size = [8, 8, 30];
    groupItems(source, [box.id, hole.id], kernel.groupBox(source, [box, hole])!);
    const file = stlOf(source);
    for (const bytes of [file, text(readStl(file)!)]) {
      const model = emptyModel();
      const item = addMesh(model, bring(bytes), 'part');
      expect(item.size).toEqual([40, 20, 10]);
      expect(item.pos[2]).toBe(5);
      expect(kernel.printable(model)!.volume).toBeCloseTo(kernel.printable(source)!.volume, -1);
      expect(read(model)).toEqual({ model });
    }
  });

  it('makes a part with too many triangles lighter, and it stays closed', () => {
    const { Manifold } = (kernel as unknown as { wasm: { Manifold: { sphere: (r: number, n: number) => never } } }).wasm;
    const mesh = (DesignKernel as unknown as { meshOf: (solid: never) => { positions: Float32Array; index: Uint32Array } }).meshOf(Manifold.sphere(20, 200));
    expect(mesh.index.length / 3).toBeGreaterThan(MAX_MESH_TRIANGLES);
    const made = bring(toStl(mesh as never));
    expect(decodeMesh(made.data)!.index.length / 3).toBeLessThanOrEqual(MAX_MESH_TRIANGLES);
    expect(made.off).toBeGreaterThan(0);
    const model = emptyModel();
    addMesh(model, made, 'ball');
    expect(kernel.printable(model)!.volume / (4 / 3 * Math.PI * 8000)).toBeGreaterThan(0.98);
  });

  it('says why a file cannot be used', () => {
    const corners = readStl(stlOf(ball()))!;
    expect(kernel.bring(corners.slice(9))).toEqual({ problem: 'open' });
    expect(kernel.bring(corners.map(value => value * 100))).toEqual({ problem: 'too-large' });
    expect(readStl(new Uint8Array(200))).toBeNull();
    expect(readStl(new TextEncoder().encode('hello'))).toBeNull();
    expect(readStl(new TextEncoder().encode('solid x\nvertex 0 0 nope\nendsolid'))).toBeNull();
  });

  it('keeps triangles once, and forgets them with the last object', () => {
    const model = emptyModel();
    const made = bring(stlOf(ball()));
    const a = addMesh(model, made, 'a');
    const b = addMesh(model, made, 'b');
    expect(Object.keys(model.meshes!)).toHaveLength(1);
    removeItems(model, [a.id]);
    expect(model.meshes).toBeDefined();
    removeItems(model, [b.id]);
    expect(model.meshes).toBeUndefined();
  });

  it('refuses triangles that lie', () => {
    const model = emptyModel();
    const item = addMesh(model, bring(stlOf(ball())), 'a');
    const name = item.props!.mesh!;
    const other = encodeMesh([0, 0, 0, 0.5, 0, 0, 0, 0.5, 0, 0, 0, 0.5], [0, 2, 1, 0, 1, 3, 0, 3, 2, 1, 2, 3]);
    expect(read({ ...model, meshes: { [name]: other } })).toEqual({ problem: 'bad-mesh' });
    expect(read({ ...model, meshes: { [name]: 'AAAA' } })).toEqual({ problem: 'bad-mesh' });
    expect(read({ ...model, meshes: [] })).toHaveProperty('problem');
    // A corner that does not exist.
    const wrong = encodeMesh([0, 0, 0, 0.5, 0, 0, 0, 0.5, 0, 0, 0, 0.5], [0, 2, 1, 0, 1, 3, 0, 3, 2, 1, 2, 9]);
    expect(decodeMesh(wrong)).toBeNull();
    // Triangles nobody uses are dropped; an open surface shows nothing, and breaks nothing.
    const open = encodeMesh([0, 0, 0, 0.5, 0, 0, 0, 0.5, 0, 0, 0, 0.5], [0, 2, 1, 0, 1, 3, 0, 3, 2, 0, 1, 2]);
    const made = read({ ...model, items: [{ ...item, props: { mesh: meshName(open) } }], meshes: { ...model.meshes, [meshName(open)]: open } });
    if (!('model' in made)) throw new Error('refused');
    expect(Object.keys(made.model.meshes!)).toEqual([meshName(open)]);
    expect(kernel.printable(made.model)).toBeNull();
  });

  it('welds corners written as 0 and -0', () => {
    expect(weld(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, -0, 0, 0, 0, 1, 0, 1, 0, 0])).positions).toHaveLength(9);
  });

  it('travels once in a course, and is there at every instant', () => {
    let now = 0;
    const recorder = new DesignRecorder({ model: emptyModel(), locale: 'fr', now: () => now });
    recorder.start();
    const model = emptyModel();
    now = 1000;
    const item = addMesh(model, bring(stlOf(ball())), 'a');
    recorder.captureModel(model);
    const names = clone(model.meshes!);
    for (let i = 1; i <= 50; i++) {
      now = 1000 + i * 1000;
      item.pos = [i, 0, 10] as Vec3;
      recorder.captureModel(model);
      recorder.tick();
    }
    now = 60_000;
    removeItems(model, [item.id]);
    recorder.captureModel(model);
    now = 62_000;
    const recording = recorder.finish();
    const [data] = Object.values(names);
    expect(JSON.stringify(recording).split(data!).length - 1).toBe(1);
    expect(checkDesignRecording(JSON.parse(JSON.stringify(recording)), recording.duration)).not.toBeNull();
    for (const t of [1500, 25_000, 45_000, 59_000]) expect(designStateAt(recording, t).state.model.meshes, String(t)).toEqual(names);
    expect(designStateAt(recording, 61_000).state.model.meshes).toBeUndefined();
    expect(designStateAt(recording, 500).state.model.meshes).toBeUndefined();
  });

  it('travels with a step of a live, checked', () => {
    const before = emptyModel();
    const after = emptyModel();
    addMesh(after, bring(stlOf(ball())), 'a');
    const step = diffModel(before, after)!;
    expect(checkDesignOp({ k: 'step', step: JSON.parse(JSON.stringify(step)) })).toMatchObject({ step: { m: after.meshes } });
    expect(checkDesignOp({ k: 'step', step: { ...step, m: { mabc: Object.values(after.meshes!)[0] } } })).toBeNull();
    applyModelPatch(before, step);
    expect(before).toEqual(after);
  });
});
