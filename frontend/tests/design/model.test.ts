import { beforeAll, describe, expect, it } from 'vitest';
import type { DesignKernel } from '~/lib/design/kernel';
import { loadKernel } from '~/lib/design/kernel';
import type { Mat3 } from '~/lib/design/model';
import {
  DesignLimitError, addShape, alignItems, anglesOf, checkItem, checkModel, childrenOf, clone, dropItems,
  duplicateItems, emptyModel, groupItems, itemOf, itemsProblem, moveItems, newId, normalAngle, removeItems,
  rotate, rotationOf, round, tidyItem, ungroupItems,
} from '~/lib/design/model';
import type { DesignBox, DesignItem, DesignModel, Vec3 } from '~/types/design';
import {
  DESIGN_COLORS, MAX_DESIGN_DEPTH, MAX_DESIGN_DISTANCE, MAX_DESIGN_ITEMS, MAX_DESIGN_SIZE, MIN_DESIGN_SIZE,
} from '~/types/design';

const item = (id: string, over: Partial<DesignItem> = {}): DesignItem => ({
  id, kind: 'box', size: [10, 10, 10], pos: [0, 0, 5], rot: [0, 0, 0], ...over,
});
const modelOf = (...items: DesignItem[]): DesignModel => ({ format: 1, unit: 'mm', items });
const box = (min: Vec3, max: Vec3): DesignBox => ({ min, max });
const anyBox = box([-20, -5, 0], [20, 5, 10]);

const closeVec = (value: Vec3, wanted: Vec3, digits = 2) => {
  for (let axis = 0; axis < 3; axis++) expect(value[axis]).toBeCloseTo(wanted[axis]!, digits);
};
const closeMatrix = (value: Mat3, wanted: Mat3) => {
  for (let row = 0; row < 3; row++) closeVec(value[row]!, wanted[row]!, 3);
};

/** `count` groups one inside the other, around a box. */
const nested = (count: number): DesignItem[] => [
  ...Array.from({ length: count }, (_, i) => item(`g${i}`, { kind: 'group', ...(i ? { parent: `g${i - 1}` } : {}) })),
  item('leaf', count ? { parent: `g${count - 1}` } : {}),
];

/** Two boxes 30 mm apart along X, made into one group. */
const grouped = () => {
  const model = modelOf(item('a', { pos: [-15, 0, 5] }), item('b', { pos: [15, 0, 5] }));
  const group = groupItems(model, ['a', 'b'], anyBox)!;
  return { model, group };
};

describe('the numbers of a model', () => {
  it('rounds to hundredths and never gives minus zero', () => {
    expect(round(0.1 + 0.2)).toBe(0.3);
    expect(round(1.23456)).toBe(1.23);
    expect(Object.is(round(-0.001), 0)).toBe(true);
  });

  it('brings angles back between -180 (excluded) and 180', () => {
    const wanted: Array<[number, number]> = [[0, 0], [360, 0], [-360, 0], [180, 180], [-180, 180], [190, -170], [-190, 170], [540, 180], [720.5, 0.5], [-90, -90]];
    for (const [given, angle] of wanted) expect(normalAngle(given)).toBe(angle);
  });

  it('never gives -180, even for an angle that rounds to it', () => {
    expect(normalAngle(180.001)).toBe(180);
  });

  it('clamps sizes and positions and turns angles back', () => {
    const it_ = item('a', { size: [0, 5000, 12.345], pos: [-9999, 9999, 1.005001], rot: [450, -181, 359] });
    tidyItem(it_);
    expect(it_.size).toEqual([MIN_DESIGN_SIZE, MAX_DESIGN_SIZE, 12.35]);
    expect(it_.pos).toEqual([-MAX_DESIGN_DISTANCE, MAX_DESIGN_DISTANCE, 1.01]);
    expect(it_.rot).toEqual([90, 179, -1]);
  });

  it('replaces NaN and Infinity', () => {
    const it_ = item('a', { size: [NaN, Infinity, -Infinity], pos: [NaN, Infinity, -Infinity], rot: [NaN, Infinity, -Infinity] });
    tidyItem(it_);
    expect(it_.size).toEqual([MIN_DESIGN_SIZE, MIN_DESIGN_SIZE, MIN_DESIGN_SIZE]);
    expect(it_.pos).toEqual([0, 0, 0]);
    expect(it_.rot).toEqual([0, 0, 0]);
  });
});

describe('the rotations', () => {
  it('turns around X, then Y, then Z', () => {
    closeVec(rotate(rotationOf([0, 0, 90]), [1, 0, 0]), [0, 1, 0]);
    closeVec(rotate(rotationOf([90, 0, 0]), [0, 0, 1]), [0, -1, 0]);
    closeVec(rotate(rotationOf([0, 90, 0]), [1, 0, 0]), [0, 0, -1]);
    // X first (Y goes to Z), then Z (which leaves Z alone).
    closeVec(rotate(rotationOf([90, 0, 90]), [0, 1, 0]), [0, 0, 1]);
  });

  it('gives back the angles of a rotation', () => {
    const sets: Vec3[] = [[0, 0, 0], [30, 0, 0], [0, 45, 0], [0, 0, 120], [10, 20, 30], [-170, 60, 135], [180, 0, 0], [45, -89, -45], [12.5, 33.33, -77.7]];
    for (const angles of sets) closeVec(anglesOf(rotationOf(angles)), angles, 1);
    closeMatrix(rotationOf(anglesOf(rotationOf([20, 130, -40]))), rotationOf([20, 130, -40]));
  });

  it('gives the same rotation when looking straight up or down', () => {
    const sets: Vec3[] = [[0, 90, 0], [0, -90, 0], [30, 90, 0], [30, -90, 0], [0, 90, 50], [25, 90, -70], [-120, -90, 45], [180, 90, 180]];
    for (const angles of sets) closeMatrix(rotationOf(anglesOf(rotationOf(angles))), rotationOf(angles));
  });
});

describe('adding and removing shapes', () => {
  it('stands a shape on the workplane', () => {
    const model = emptyModel();
    const added = addShape(model, 'box', [3, 4]);
    expect(added.pos).toEqual([3, 4, added.size[2] / 2]);
    expect(model.items).toEqual([added]);
  });

  it('colours the solids and not the holes', () => {
    const model = emptyModel();
    const first = addShape(model, 'box');
    const hole = addShape(model, 'cylinder', [0, 0], true);
    const second = addShape(model, 'sphere');
    expect(first.color).toBe(DESIGN_COLORS[0]);
    expect(second.color).toBe(DESIGN_COLORS[1]);
    expect(hole.hole).toBe(true);
    expect(hole).not.toHaveProperty('color');
    expect(first).not.toHaveProperty('hole');
  });

  it('does not share the lists of the shape with the item', () => {
    const model = emptyModel();
    addShape(model, 'tube').props!.wall = 5;
    addShape(model, 'box').size[0] = 99;
    expect(addShape(model, 'tube').props).toEqual({ wall: 2 });
    expect(addShape(model, 'box').size).toEqual([20, 20, 20]);
  });

  it('gives every addition its own id', () => {
    const model = emptyModel();
    for (let i = 0; i < MAX_DESIGN_ITEMS; i++) addShape(model, 'box');
    expect(new Set(model.items.map(i => i.id)).size).toBe(MAX_DESIGN_ITEMS);
  });

  it('draws again when an id is taken', () => {
    const values = [...Array(12).fill(0), ...Array(6).fill(0.5)];
    let n = 0;
    const model = modelOf(item('box-aaaaaa'));
    expect(newId(model, 'box', () => values[6 + n++]!)).toBe('box-ssssss');
  });

  it('refuses one shape too many', () => {
    const model = modelOf(...Array.from({ length: MAX_DESIGN_ITEMS }, (_, i) => item(`i${i}`)));
    expect(() => addShape(model, 'box')).toThrow(DesignLimitError);
    expect(model.items).toHaveLength(MAX_DESIGN_ITEMS);
  });

  it('removes a group with everything in it and leaves locked items', () => {
    const model = modelOf(...nested(2), item('kept', { locked: true }), item('gone'));
    removeItems(model, ['g0', 'kept', 'gone']);
    expect(model.items.map(i => i.id)).toEqual(['kept']);
  });
});

describe('duplicating', () => {
  it('copies a group with its children and moves only the group', () => {
    const { model, group } = grouped();
    const before = clone(model.items);
    const [copyId] = duplicateItems(model, [group.id], [100, 0, 0]);
    expect(model.items).toHaveLength(6);
    expect(model.items.slice(0, 3)).toEqual(before);
    expect(new Set(model.items.map(i => i.id)).size).toBe(6);
    const copy = itemOf(model, copyId!)!;
    expect(copy.pos).toEqual([group.pos[0] + 100, group.pos[1], group.pos[2]]);
    const children = childrenOf(model, copyId!);
    expect(children.map(c => c.pos)).toEqual(childrenOf(model, group.id).map(c => c.pos));
  });

  it('returns the ids of the copies in the order asked', () => {
    const model = modelOf(item('a', { name: 'A' }), item('b', { name: 'B' }));
    const ids = duplicateItems(model, ['b', 'a']);
    expect(ids.map(id => itemOf(model, id)!.name)).toEqual(['B', 'A']);
    expect(ids).not.toContain('a');
    expect(ids).not.toContain('b');
  });

  it('refuses to go over the limit and changes nothing', () => {
    const model = modelOf(...Array.from({ length: MAX_DESIGN_ITEMS - 1 }, (_, i) => item(`i${i}`)));
    expect(() => duplicateItems(model, ['i0', 'i1'])).toThrow(DesignLimitError);
    expect(model.items).toHaveLength(MAX_DESIGN_ITEMS - 1);
  });
});

describe('grouping', () => {
  it('makes the children relative to the centre of the group', () => {
    const { model, group } = grouped();
    expect(group.pos).toEqual([0, 0, 5]);
    expect(group.size).toEqual([40, 10, 10]);
    expect(group.props).toEqual({ base: [40, 10, 10] });
    expect(itemOf(model, 'a')).toMatchObject({ parent: group.id, pos: [-15, 0, 0] });
    expect(itemOf(model, 'b')).toMatchObject({ parent: group.id, pos: [15, 0, 0] });
  });

  it('takes the place of its first member and the colour of its first solid', () => {
    const model = modelOf(item('x'), item('h', { hole: true }), item('y'), item('b', { color: '#123456' }));
    const group = groupItems(model, ['b', 'h'], anyBox)!;
    expect(model.items.map(i => i.id)).toEqual(['x', group.id, 'h', 'y', 'b']);
    expect(group.color).toBe('#123456');
    expect(group).not.toHaveProperty('hole');
  });

  it('is a hole when made of holes only', () => {
    const model = modelOf(item('a', { hole: true }), item('b', { hole: true }));
    const group = groupItems(model, ['a', 'b'], anyBox)!;
    expect(group.hole).toBe(true);
    expect(group).not.toHaveProperty('color');
  });

  it('needs two members that are neither templates nor locked', () => {
    const model = modelOf(item('a'), item('t', { kind: 'template' }), item('l', { locked: true }));
    const before = clone(model.items);
    expect(groupItems(model, ['a'], anyBox)).toBeNull();
    expect(groupItems(model, ['a', 't', 'l', 'missing'], anyBox)).toBeNull();
    expect(model.items).toEqual(before);
  });

  it('leaves templates and locked items out of a larger selection', () => {
    const model = modelOf(item('a'), item('b'), item('t', { kind: 'template' }), item('l', { locked: true }));
    const group = groupItems(model, ['a', 'b', 't', 'l'], anyBox)!;
    expect(childrenOf(model, group.id).map(i => i.id)).toEqual(['a', 'b']);
    expect(itemOf(model, 't')).not.toHaveProperty('parent');
    expect(itemOf(model, 'l')).not.toHaveProperty('parent');
  });

  it('goes as deep as allowed and no deeper', () => {
    const fits = modelOf(...nested(MAX_DESIGN_DEPTH - 1), item('o'));
    expect(groupItems(fits, ['g0', 'o'], anyBox)).not.toBeNull();
    const full = modelOf(...nested(MAX_DESIGN_DEPTH), item('o'));
    expect(() => groupItems(full, ['g0', 'o'], anyBox)).toThrow('too-deep');
    expect(itemOf(full, 'o')).not.toHaveProperty('parent');
  });

  it('refuses a group larger than anything may be, and changes nothing', () => {
    const model = modelOf(item('a', { pos: [-800, 0, 5] }), item('b', { pos: [800, 0, 5] }));
    const before = JSON.stringify(model);
    expect(() => groupItems(model, ['a', 'b'], box([-805, -5, 0], [805, 5, 10]))).toThrow('too-large');
    expect(JSON.stringify(model)).toBe(before);
  });
});

describe('ungrouping', () => {
  it('brings the children back where they are seen after the group was moved and turned', () => {
    const { model, group } = grouped();
    group.pos = [100, 50, 10];
    group.rot = [0, 0, 90];
    expect(ungroupItems(model, group.id)).toEqual(['a', 'b']);
    expect(model.items.map(i => i.id)).toEqual(['a', 'b']);
    expect(itemOf(model, 'a')).toMatchObject({ pos: [100, 35, 10], rot: [0, 0, 90], size: [10, 10, 10] });
    expect(itemOf(model, 'b')).toMatchObject({ pos: [100, 65, 10], rot: [0, 0, 90] });
    expect(itemOf(model, 'a')).not.toHaveProperty('parent');
  });

  it('doubles the size and offset of a child along the axis that was stretched', () => {
    const { model, group } = grouped();
    group.size = [80, 10, 10];
    ungroupItems(model, group.id);
    expect(itemOf(model, 'a')).toMatchObject({ size: [20, 10, 10], pos: [-30, 0, 5] });
    expect(itemOf(model, 'b')).toMatchObject({ size: [20, 10, 10], pos: [30, 0, 5] });
  });

  it('gives the stretch to the axis of a child that was turned inside', () => {
    const { model, group } = grouped();
    itemOf(model, 'a')!.rot = [0, 0, 90];
    group.size = [80, 10, 10];
    ungroupItems(model, group.id);
    expect(itemOf(model, 'a')).toMatchObject({ size: [10, 20, 10], rot: [0, 0, 90] });
  });

  it('keeps the grandchildren under the child group that is freed', () => {
    const { model, group } = grouped();
    model.items.push(item('c', { pos: [60, 0, 5] }));
    const outer = groupItems(model, [group.id, 'c'], box([-20, -5, 0], [65, 5, 10]))!;
    ungroupItems(model, outer.id);
    expect(itemOf(model, group.id)).not.toHaveProperty('parent');
    expect(itemOf(model, group.id)!.pos).toEqual([0, 0, 5]);
    expect(childrenOf(model, group.id).map(i => i.pos)).toEqual([[-15, 0, 0], [15, 0, 0]]);
  });

  it('hands the children of an inner group to the group around it', () => {
    const { model, group } = grouped();
    model.items.push(item('c', { pos: [60, 0, 5] }));
    const outer = groupItems(model, [group.id, 'c'], box([-20, -5, 0], [65, 5, 10]))!;
    ungroupItems(model, group.id);
    expect(childrenOf(model, outer.id).map(i => i.id).sort()).toEqual(['a', 'b', 'c']);
  });

  it('leaves a locked group, a shape or an unknown id alone', () => {
    const { model, group } = grouped();
    group.locked = true;
    const before = clone(model.items);
    expect(ungroupItems(model, group.id)).toEqual([]);
    expect(ungroupItems(model, 'a')).toEqual([]);
    expect(ungroupItems(model, 'missing')).toEqual([]);
    expect(model.items).toEqual(before);
  });
});

describe('aligning, dropping and moving', () => {
  const setUp = () => {
    const model = modelOf(item('a'), item('b'), item('l', { locked: true }));
    const boxes: Record<string, DesignBox> = {
      a: box([0, 0, 0], [10, 10, 10]),
      b: box([30, 30, 30], [50, 50, 50]),
      l: box([-5, -5, -5], [5, 5, 5]),
    };
    for (const i of model.items) {
      const { min, max } = boxes[i.id]!;
      i.pos = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
    }
    return { model, boxes };
  };

  for (const axis of [0, 1, 2] as const) {
    for (const [mode, a, b] of [['min', 5, 10], ['centre', 25, 25], ['max', 45, 40]] as const) {
      it(`aligns on the ${mode} side along axis ${axis}`, () => {
        const { model, boxes } = setUp();
        alignItems(model, ['a', 'b'], boxes, axis, mode);
        expect(itemOf(model, 'a')!.pos[axis]).toBe(a);
        expect(itemOf(model, 'b')!.pos[axis]).toBe(b);
      });
    }
  }

  it('does not move locked items when aligning, but counts their room', () => {
    const { model, boxes } = setUp();
    alignItems(model, ['a', 'b', 'l'], boxes, 0, 'min');
    expect(model.items.map(i => i.pos[0])).toEqual([0, 5, 0]);
  });

  it('does nothing when there is only one item to align', () => {
    const { model, boxes } = setUp();
    alignItems(model, ['a'], boxes, 0, 'max');
    expect(itemOf(model, 'a')!.pos).toEqual([5, 5, 5]);
  });

  it('keeps positions within reach when aligning at the edge', () => {
    const model = modelOf(item('a', { size: [100, 10, 10], pos: [MAX_DESIGN_DISTANCE, 0, 5] }), item('b'));
    alignItems(model, ['a', 'b'], { a: box([1950, -5, 0], [2050, 5, 10]), b: box([-5, -5, 0], [5, 5, 10]) }, 0, 'max');
    expect(checkModel(model)).toHaveProperty('model');
  });

  it('drops items on the workplane, from above or below', () => {
    const { model, boxes } = setUp();
    dropItems(model, ['b', 'l'], boxes);
    expect(itemOf(model, 'b')!.pos[2]).toBe(10);
    expect(itemOf(model, 'l')!.pos[2]).toBe(0);
    expect(itemOf(model, 'a')!.pos[2]).toBe(5);
    dropItems(model, ['a'], { a: box([0, 0, -3], [10, 10, 7]) });
    expect(itemOf(model, 'a')!.pos[2]).toBe(8);
  });

  it('moves the top-level items that are not locked, within reach', () => {
    const { model, group } = grouped();
    model.items.push(item('l', { locked: true }));
    moveItems(model, [group.id, 'a', 'l'], [5000, 1, -1]);
    expect(group.pos).toEqual([MAX_DESIGN_DISTANCE, 1, 4]);
    expect(itemOf(model, 'a')!.pos).toEqual([-15, 0, 0]);
    expect(itemOf(model, 'l')!.pos).toEqual([0, 0, 5]);
  });
});

describe('checking what cannot be trusted', () => {
  const good = () => item('a');
  const refused = (over: Record<string, unknown>) => expect(checkItem({ ...good(), ...over }), JSON.stringify(over)).toBeNull();

  it('refuses what is not an item', () => {
    for (const value of [null, undefined, 1, 'box', [], true]) expect(checkItem(value)).toBeNull();
  });

  it('refuses wrong types, kinds and ids', () => {
    for (const id of [1, '', 'a b', 'a/b', 'é', 'x'.repeat(25)]) refused({ id });
    for (const kind of ['pyramid', 3, undefined]) refused({ kind });
    refused({ name: 3 });
    refused({ name: 'x'.repeat(61) });
    refused({ parent: 'a' });
    refused({ parent: 'no way' });
    refused({ parent: null });
    refused({ hole: 'yes' });
    refused({ locked: 1 });
    refused({ props: [] });
    refused({ props: null });
  });

  it('refuses numbers that are not finite or out of range', () => {
    for (const bad of [[1, 2], [1, 2, 3, 4], '1,2,3', [1, '2', 3], [NaN, 1, 1], [1, Infinity, 1], [1, 1, null]]) {
      refused({ size: bad });
      refused({ pos: bad });
      refused({ rot: bad });
    }
    refused({ size: [0, 1, 1] });
    refused({ size: [1, MAX_DESIGN_SIZE + 1, 1] });
    refused({ pos: [MAX_DESIGN_DISTANCE + 1, 0, 0] });
    refused({ rot: [361, 0, 0] });
  });

  it('refuses a bad colour', () => {
    for (const color of ['red', '#fff', '#12345g', 'url(x)', 3]) refused({ color });
  });

  it('refuses bad properties', () => {
    for (const sides of [1, 2, -3, 3.5, 65, '6']) refused({ props: { sides } });
    for (const wall of [0, -1, NaN, Infinity, '2']) refused({ props: { wall } });
    for (const top of [-0.1, 1.1, NaN, '0']) refused({ props: { top } });
    refused({ props: { base: [0, 1, 1] } });
    refused({ props: { ref: 'a b' } });
    expect(checkItem({ ...good(), props: { sides: 0 } })!.props).toEqual({ sides: 0 });
    expect(checkItem({ ...good(), props: { sides: 3 } })!.props).toEqual({ sides: 3 });
  });

  it('wants a template to name a part that exists', () => {
    refused({ kind: 'template' });
    refused({ kind: 'template', props: {} });
    const template = { ...good(), kind: 'template', props: { ref: 'uno' } };
    expect(checkItem(template, new Set(['uno']))).toEqual(template);
    expect(checkItem(template, new Set(['other']))).toBeNull();
  });

  it('drops the fields it does not know', () => {
    const clean = checkItem({ ...good(), extra: 1, name: '', hole: false, locked: false, props: { evil: true } });
    expect(clean).toEqual(good());
  });

  it('gives back a valid model equal to itself', () => {
    const model = modelOf(
      item('g', { kind: 'group', name: 'Case', color: '#3b82f6', locked: true, props: { base: [10, 10, 10] } }),
      item('c', { kind: 'cylinder', parent: 'g', props: { sides: 6 } }),
      item('t', { kind: 'tube', parent: 'g', hole: true, props: { wall: 2 } }),
      item('k', { kind: 'cone', props: { top: 0.5 } }),
    );
    expect(checkModel(clone(model))).toEqual({ model });
  });

  it('refuses a wrong document', () => {
    for (const value of [null, [], {}, { ...emptyModel(), format: 2 }, { ...emptyModel(), format: '1' }, { ...emptyModel(), unit: 'in' }]) {
      expect(checkModel(value)).toEqual({ problem: 'bad-format' });
    }
    expect(checkModel({ format: 1, unit: 'mm', items: {} })).toEqual({ problem: 'bad-items' });
    expect(checkModel({ format: 1, unit: 'mm', items: [null] })).toEqual({ problem: 'bad-item' });
  });

  it('refuses parents that make no sense', () => {
    expect(checkModel(modelOf(item('a', { parent: 'nope' })))).toEqual({ problem: 'bad-parent' });
    expect(checkModel(modelOf(item('a'), item('b', { parent: 'a' })))).toEqual({ problem: 'bad-parent' });
    expect(checkModel(modelOf(item('a'), item('a')))).toEqual({ problem: 'duplicate-id' });
    const cycle = modelOf(item('a', { kind: 'group', parent: 'b' }), item('b', { kind: 'group', parent: 'a' }));
    expect(checkModel(cycle)).toEqual({ problem: 'too-deep' });
  });

  it('counts items and depth', () => {
    const many = Array.from({ length: MAX_DESIGN_ITEMS + 1 }, (_, i) => item(`i${i}`));
    expect(checkModel(modelOf(...many))).toEqual({ problem: 'too-many-items' });
    expect(itemsProblem(many)).toBe('too-many-items');
    expect(itemsProblem(many.slice(1))).toBeNull();
    expect(itemsProblem(nested(MAX_DESIGN_DEPTH))).toBeNull();
    expect(itemsProblem(nested(MAX_DESIGN_DEPTH + 2))).toBe('too-deep');
  });

  it('refuses one level of groups more than grouping allows', () => {
    expect(itemsProblem(nested(MAX_DESIGN_DEPTH + 1))).toBe('too-deep');
  });
});

describe('grouping with the real geometry', () => {
  let kernel: DesignKernel;
  beforeAll(async () => {
    kernel = await loadKernel();
  });

  it('leaves every object where it was after a group and an ungroup', () => {
    const model = emptyModel();
    const a = addShape(model, 'box', [-12, 3]);
    const b = addShape(model, 'wedge', [25, -8]);
    b.size = [30, 10, 15];
    b.rot = [20, 35, 50];
    const before = kernel.boxes(model);
    const group = groupItems(model, [a.id, b.id], kernel.groupBox(model, [a, b])!)!;
    ungroupItems(model, group.id);
    const after = kernel.boxes(model);
    expect(Object.keys(after).sort()).toEqual([a.id, b.id].sort());
    for (const id of [a.id, b.id]) {
      for (const side of ['min', 'max'] as const) {
        for (let axis = 0; axis < 3; axis++) expect(Math.abs(after[id]![side][axis]! - before[id]![side][axis]!)).toBeLessThan(0.02);
      }
    }
  });
});

describe('templates in a model', () => {
  it('lays the parts of a circuit in a row, centred, standing on the plane', async () => {
    const { rowOfTemplates } = await import('../../app/lib/design/model');
    const model = rowOfTemplates([{ ref: 'a', size: [20, 10, 4] }, { ref: 'b', size: [40, 10, 8] }], 10);
    expect(model.items.map(item => [item.kind, item.props?.ref, item.pos])).toEqual([
      ['template', 'a', [-25, 0, 2]],
      ['template', 'b', [15, 0, 4]],
    ]);
  });

  it('adds an opening where the template stands, turned with it', async () => {
    const { addOpening, addTemplate, emptyModel: empty } = await import('../../app/lib/design/model');
    const model = empty();
    const template = addTemplate(model, { ref: 'a', size: [20, 10, 4] }, [100, 0]);
    template.rot = [0, 0, 90];
    const hole = addOpening(model, template, { kind: 'box', size: [6, 2, 2], pos: [13, 0, 0], rot: [0, 0, 0] }, 'USB');
    expect(hole.hole).toBe(true);
    expect(hole.pos).toEqual([100, 13, 2]);
    expect(hole.rot).toEqual([0, 0, 90]);
    expect(hole.name).toBe('USB');
  });
});
