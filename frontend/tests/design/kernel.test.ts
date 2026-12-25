import { beforeAll, describe, expect, it } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';
import type { DesignKernel } from '~/lib/design/kernel';
import { loadKernel } from '~/lib/design/kernel';
import { to3mf, toStl } from '~/lib/design/export';
import { addShape, emptyModel, groupItems, ungroupItems, unionBox } from '~/lib/design/model';

let kernel: DesignKernel;
beforeAll(async () => {
  kernel = await loadKernel();
});

const near = (value: number, wanted: number, part = 0.01) => expect(Math.abs(value - wanted)).toBeLessThan(Math.abs(wanted) * part + 1e-6);

describe('the solids of a model', () => {
  it('measures a box', () => {
    const model = emptyModel();
    const box = addShape(model, 'box');
    box.size = [10, 20, 30];
    const built = kernel.build(model, box);
    near(built.volume, 6000, 1e-6);
    expect(built.box).toEqual({ min: [-5, -10, -15], max: [5, 10, 15] });
  });

  it('gives each shape its volume', () => {
    const model = emptyModel();
    const volume = (kind: Parameters<typeof addShape>[1]) => kernel.build(model, addShape(model, kind)).volume;
    near(volume('cylinder'), Math.PI * 100 * 20);
    near(volume('sphere'), (4 / 3) * Math.PI * 1000, 0.02);
    near(volume('cone'), (Math.PI * 100 * 20) / 3);
    near(volume('wedge'), 4000, 1e-6);
    near(volume('tube'), Math.PI * (100 - 64) * 20);
  });

  it('digs a hole into a group, and keeps it when the group is stretched', () => {
    const model = emptyModel();
    const body = addShape(model, 'box');
    const hole = addShape(model, 'box', [0, 0], true);
    hole.size = [10, 10, 40];
    const group = groupItems(model, [body.id, hole.id], kernel.groupBox(model, [body, hole])!)!;
    expect(group.size).toEqual([20, 20, 20]);
    expect(group.pos).toEqual([0, 0, 10]);
    near(kernel.build(model, group).volume, 8000 - 2000, 1e-6);
    group.size = [40, 20, 20];
    near(kernel.build(model, group).volume, 2 * 6000, 1e-6);
    expect(kernel.boxOf(model, group)).toEqual({ min: [-20, -10, 0], max: [20, 10, 20] });
  });

  it('puts the children back where they were when a group is taken apart', () => {
    const model = emptyModel();
    const a = addShape(model, 'box', [10, 0]);
    const b = addShape(model, 'cylinder', [40, 5]);
    b.rot = [0, 0, 30];
    const group = groupItems(model, [a.id, b.id], kernel.groupBox(model, [a, b])!)!;
    group.pos = [group.pos[0] + 7, group.pos[1], group.pos[2]];
    group.rot = [0, 0, 90];
    const turned = kernel.boxOf(model, group)!;
    ungroupItems(model, group.id);
    expect(model.items.map(item => item.id)).toEqual([a.id, b.id]);
    const after = unionBox(Object.values(kernel.boxes(model)))!;
    for (let axis = 0; axis < 3; axis++) {
      near(after.min[axis]!, turned.min[axis]!, 1e-3);
      near(after.max[axis]!, turned.max[axis]!, 1e-3);
    }
  });

  it('prints the solids, and neither the lone holes nor what is hidden in them', () => {
    const model = emptyModel();
    addShape(model, 'box', [0, 0]);
    addShape(model, 'box', [10, 0]);
    addShape(model, 'sphere', [100, 0], true);
    const printable = kernel.printable(model)!;
    near(printable.volume, 12000, 1e-6);
    expect(printable.box).toEqual({ min: [-10, -10, 0], max: [20, 10, 20] });
    expect(kernel.printable(emptyModel())).toBeNull();
  });

  it('tells how much two objects overlap', () => {
    const model = emptyModel();
    const a = addShape(model, 'box', [0, 0]);
    const b = addShape(model, 'box', [15, 0]);
    near(kernel.overlap(model, a, b), 5 * 20 * 20, 1e-6);
    b.pos = [30, 0, 10];
    expect(kernel.overlap(model, a, b)).toBe(0);
  });
});

describe('the files for a slicer', () => {
  it('writes a closed STL', () => {
    const model = emptyModel();
    addShape(model, 'tube');
    const mesh = kernel.printable(model)!;
    const stl = toStl(mesh, 'tube');
    const view = new DataView(stl.buffer);
    const count = view.getUint32(80, true);
    expect(count).toBe(mesh.index.length / 3);
    expect(stl.length).toBe(84 + 50 * count);
    // Closed: every edge is used once in each direction.
    const edges = new Map<string, number>();
    for (let t = 0; t < count; t++) {
      const corner = (n: number) => [0, 1, 2].map(axis => view.getFloat32(84 + t * 50 + 12 + n * 12 + axis * 4, true)).join(',');
      for (let n = 0; n < 3; n++) {
        const [from, to] = [corner(n), corner((n + 1) % 3)];
        edges.set(`${from}>${to}`, (edges.get(`${from}>${to}`) ?? 0) + 1);
      }
    }
    for (const [edge, uses] of edges) {
      expect(uses).toBe(1);
      expect(edges.get(edge.split('>').reverse().join('>'))).toBe(1);
    }
  });

  it('writes a 3MF in millimetres', () => {
    const model = emptyModel();
    addShape(model, 'box');
    const files = unzipSync(to3mf(kernel.printable(model)!));
    expect(Object.keys(files).sort()).toEqual(['3D/3dmodel.model', '[Content_Types].xml', '_rels/.rels']);
    const xml = strFromU8(files['3D/3dmodel.model']!);
    expect(xml).toContain('unit="millimeter"');
    expect(xml.match(/<vertex /g)).toHaveLength(8);
    expect(xml.match(/<triangle /g)).toHaveLength(12);
  });
});
