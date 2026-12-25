import type { DesignBox, DesignItem, DesignItemKind, DesignModel, DesignShapeKind, SketchPoint, Vec3 } from '../../types/design';
import {
  DESIGN_COLORS, DESIGN_KINDS, MAX_DESIGN_DEPTH, MAX_DESIGN_DISTANCE, MAX_DESIGN_ITEMS, MAX_DESIGN_SIZE, MAX_DESIGN_TEXT, MAX_MESHES_CHARS, MAX_SKETCH_POINTS,
  MIN_DESIGN_SIZE,
} from '../../types/design';
import { isMesh, meshName } from './mesh';

/**
 * The rules of a 3D model, without a screen and without geometry: what adding,
 * grouping, aligning or duplicating does to the document. Where a rule needs to
 * know how much room something takes, it is given the boxes (`DesignBox`) that
 * the geometry kernel measured.
 *
 * Every function changes the model it is given, in place.
 */

export function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function emptyModel(): DesignModel {
  return { format: 1, unit: 'mm', items: [] };
}

// ------------------------------------------------------------------ Numbers

/** Hundredths of a millimetre and of a degree: finer than a printer, and no 0.30000000000000004. */
export function round(value: number): number {
  const rounded = Math.round(value * 100) / 100;
  return rounded === 0 ? 0 : rounded;
}

const roundVec = (v: Vec3): Vec3 => [round(v[0]), round(v[1]), round(v[2])];
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** An angle between -180 (excluded) and 180 degrees. */
export function normalAngle(degrees: number): number {
  // Rounded first: 180.001 is 180, not -180.
  const turned = ((round(degrees) % 360) + 360) % 360;
  return round(turned > 180 ? turned - 360 : turned);
}

/** Brings an item back inside what a model accepts. */
export function tidyItem(item: DesignItem): void {
  item.size = roundVec(item.size.map(v => clamp(Number.isFinite(v) ? v : MIN_DESIGN_SIZE, MIN_DESIGN_SIZE, MAX_DESIGN_SIZE)) as Vec3);
  item.pos = roundVec(item.pos.map(v => clamp(Number.isFinite(v) ? v : 0, -MAX_DESIGN_DISTANCE, MAX_DESIGN_DISTANCE)) as Vec3);
  item.rot = item.rot.map(v => normalAngle(Number.isFinite(v) ? v : 0)) as Vec3;
}

// ------------------------------------------------------------------ Rotations

/** A rotation, as three rows. */
export type Mat3 = [Vec3, Vec3, Vec3];

const RAD = Math.PI / 180;

/** The rotation of an item: around X, then Y, then Z (the same as the kernel and the view). */
export function rotationOf(rot: Vec3): Mat3 {
  const [cx, cy, cz] = rot.map(a => Math.cos(a * RAD)) as Vec3;
  const [sx, sy, sz] = rot.map(a => Math.sin(a * RAD)) as Vec3;
  return [
    [cz * cy, cz * sy * sx - sz * cx, cz * sy * cx + sz * sx],
    [sz * cy, sz * sy * sx + cz * cx, sz * sy * cx - cz * sx],
    [-sy, cy * sx, cy * cx],
  ];
}

export function multiply(a: Mat3, b: Mat3): Mat3 {
  const out = [[0, 0, 0], [0, 0, 0], [0, 0, 0]] as Mat3;
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) out[r]![c] = a[r]![0] * b[0]![c]! + a[r]![1] * b[1]![c]! + a[r]![2] * b[2]![c]!;
  return out;
}

export function rotate(m: Mat3, v: Vec3): Vec3 {
  return [
    m[0][0] * v[0] + m[0][1] * v[1] + m[0][2] * v[2],
    m[1][0] * v[0] + m[1][1] * v[1] + m[1][2] * v[2],
    m[2][0] * v[0] + m[2][1] * v[1] + m[2][2] * v[2],
  ];
}

/** The three angles of a rotation: the opposite of `rotationOf`. */
export function anglesOf(m: Mat3): Vec3 {
  const sy = clamp(-m[2][0], -1, 1);
  if (Math.abs(sy) > 0.999999) {
    // Looking straight up or down: X and Z turn around the same line, Z is given all of it.
    return [0, normalAngle(Math.asin(sy) / RAD), normalAngle(Math.atan2(-m[0][1], m[1][1]) / RAD)];
  }
  return [
    normalAngle(Math.atan2(m[2][1], m[2][2]) / RAD),
    normalAngle(Math.asin(sy) / RAD),
    normalAngle(Math.atan2(m[1][0], m[0][0]) / RAD),
  ];
}

const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

// ------------------------------------------------------------------ Reading

export function itemOf(model: DesignModel, id: string): DesignItem | undefined {
  return model.items.find(item => item.id === id);
}

/** The items that are in no group: the ones that can be picked. */
export function topLevel(model: DesignModel): DesignItem[] {
  return model.items.filter(item => !item.parent);
}

export function childrenOf(model: DesignModel, id: string): DesignItem[] {
  return model.items.filter(item => item.parent === id);
}

/** Everything inside these items, themselves included. */
export function withDescendants(model: DesignModel, ids: Iterable<string>): Set<string> {
  const found = new Set(ids);
  let grew = true;
  while (grew) {
    grew = false;
    for (const item of model.items) {
      if (item.parent && found.has(item.parent) && !found.has(item.id)) {
        found.add(item.id);
        grew = true;
      }
    }
  }
  return found;
}

/** How many groups deep the content of this item goes: 0 for a shape. */
export function depthOf(model: DesignModel, id: string, seen = new Set<string>()): number {
  if (seen.has(id)) return Infinity;
  seen.add(id);
  const children = childrenOf(model, id);
  if (children.length === 0) return 0;
  return 1 + Math.max(...children.map(child => depthOf(model, child.id, seen)));
}

/** The box around several boxes, or null when there is none. */
export function unionBox(boxes: Array<DesignBox | undefined | null>): DesignBox | null {
  const real = boxes.filter((box): box is DesignBox => !!box);
  if (real.length === 0) return null;
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const box of real) {
    for (let axis = 0; axis < 3; axis++) {
      min[axis] = Math.min(min[axis]!, box.min[axis]!);
      max[axis] = Math.max(max[axis]!, box.max[axis]!);
    }
  }
  return { min, max };
}

export const boxSize = (box: DesignBox): Vec3 => sub(box.max, box.min);
export const boxCentre = (box: DesignBox): Vec3 => [(box.min[0] + box.max[0]) / 2, (box.min[1] + box.max[1]) / 2, (box.min[2] + box.max[2]) / 2];

// ------------------------------------------------------------------ Shapes

export interface ShapeDefinition {
  kind: DesignShapeKind;
  nameFr: string;
  nameEn: string;
  icon: string;
  size: Vec3;
  props?: DesignItem['props'];
}

/** The shapes of the list, with the size they arrive at. */
export const SHAPES: ShapeDefinition[] = [
  { kind: 'box', nameFr: 'Boîte', nameEn: 'Box', icon: 'i-ri-box-3-line', size: [20, 20, 20] },
  { kind: 'cylinder', nameFr: 'Cylindre', nameEn: 'Cylinder', icon: 'i-ri-database-2-line', size: [20, 20, 20] },
  { kind: 'sphere', nameFr: 'Sphère', nameEn: 'Sphere', icon: 'i-ri-basketball-line', size: [20, 20, 20] },
  { kind: 'cone', nameFr: 'Cône', nameEn: 'Cone', icon: 'i-ri-triangle-line', size: [20, 20, 20], props: { top: 0 } },
  { kind: 'wedge', nameFr: 'Rampe', nameEn: 'Wedge', icon: 'i-ri-shape-line', size: [20, 20, 20] },
  { kind: 'tube', nameFr: 'Tube', nameEn: 'Tube', icon: 'i-ri-donut-chart-line', size: [20, 20, 20], props: { wall: 2 } },
  { kind: 'text', nameFr: 'Texte', nameEn: 'Text', icon: 'i-ri-text', size: [30.3, 10, 2], props: { text: 'rOOm' } },
  // An angle bracket, to change point by point.
  { kind: 'sketch', nameFr: 'Esquisse', nameEn: 'Sketch', icon: 'i-ri-pen-nib-line', size: [30, 30, 10], props: { points: [[-0.5, -0.5], [0.5, -0.5], [0.5, -0.3], [-0.3, -0.3], [-0.3, 0.5], [-0.5, 0.5]] } },
];

/** What is brought from a file. Not in the list: it has no shape of its own. */
const MESH = { nameFr: 'Objet importé', nameEn: 'Imported object', icon: 'i-ri-shapes-line' };

/** The names and the picture of a kind of shape. */
export function shapeOf(kind: DesignItemKind): Pick<ShapeDefinition, 'nameFr' | 'nameEn' | 'icon'> & Partial<ShapeDefinition> | undefined {
  return kind === 'mesh' ? MESH : SHAPES.find(shape => shape.kind === kind);
}

// ------------------------------------------------------------------ Changing

const ID_LETTERS = 'abcdefghijklmnopqrstuvwxyz0123456789';

/**
 * A new id. It is drawn at random, so two people adding a shape at the same
 * time in a live do not give it the same one.
 */
export function newId(model: DesignModel, kind: DesignItemKind, random: () => number = Math.random): string {
  for (;;) {
    let id = `${kind.slice(0, 3)}-`;
    for (let i = 0; i < 6; i++) id += ID_LETTERS[Math.floor(random() * ID_LETTERS.length)];
    if (!itemOf(model, id)) return id;
  }
}

export class DesignLimitError extends Error {}

function assertRoom(model: DesignModel, more: number): void {
  if (model.items.length + more > MAX_DESIGN_ITEMS) throw new DesignLimitError('too-many-items');
}

/** Adds a shape of the list, standing on the workplane at `at` (x, y). A solid takes the next colour. */
export function addShape(model: DesignModel, kind: DesignShapeKind, at: [number, number] = [0, 0], hole = false): DesignItem {
  assertRoom(model, 1);
  const shape = SHAPES.find(one => one.kind === kind)!;
  const solids = model.items.filter(item => !item.hole && item.kind !== 'template').length;
  const item: DesignItem = {
    id: newId(model, kind),
    kind,
    size: [...shape.size],
    pos: [at[0], at[1], shape.size[2] / 2],
    rot: [0, 0, 0],
    ...(hole ? { hole: true } : { color: DESIGN_COLORS[solids % 7] }),
    ...(shape.props ? { props: clone(shape.props) } : {}),
  };
  tidyItem(item);
  model.items.push(item);
  return item;
}

/** Adds a shape brought from a file (`readStl`, then the kernel), standing on the workplane at `at`. */
export function addMesh(model: DesignModel, mesh: { data: string; size: Vec3 }, name: string, at: [number, number] = [0, 0], hole = false): DesignItem {
  assertRoom(model, 1);
  const key = meshName(mesh.data);
  const meshes = { ...model.meshes, [key]: mesh.data };
  if (meshesSize(meshes) > MAX_MESHES_CHARS) throw new DesignLimitError('too-heavy');
  model.meshes = meshes;
  const item: DesignItem = {
    id: newId(model, 'mesh'),
    kind: 'mesh',
    ...(name.trim() ? { name: name.trim().slice(0, 60) } : {}),
    size: [...mesh.size],
    pos: [at[0], at[1], mesh.size[2] / 2],
    rot: [0, 0, 0],
    ...(hole ? { hole: true } : { color: DESIGN_COLORS[7] }),
    props: { mesh: key },
  };
  tidyItem(item);
  model.items.push(item);
  return item;
}

const meshesSize = (meshes: Record<string, string>): number => Object.values(meshes).reduce((sum, text) => sum + text.length, 0);

/** The triangles that at least one object uses. */
export function usedMeshes(model: Pick<DesignModel, 'items' | 'meshes'>): Record<string, string> {
  const used = new Set(model.items.map(item => item.props?.mesh));
  return Object.fromEntries(Object.entries(model.meshes ?? {}).filter(([name]) => used.has(name)));
}

/** Forgets the triangles that no object uses any more. */
export function dropUnusedMeshes(model: DesignModel): void {
  if (!model.meshes) return;
  const used = usedMeshes(model);
  if (Object.keys(used).length === 0) delete model.meshes;
  else if (Object.keys(used).length !== Object.keys(model.meshes).length) model.meshes = used;
}

/** What these rules need to know of a template (see `templates.ts`). */
export interface TemplateShape {
  ref: string;
  size: Vec3;
}

/** Adds an electronic part at its real size, standing on the workplane at `at`. It is shown and never printed. */
export function addTemplate(model: DesignModel, template: TemplateShape, at: [number, number] = [0, 0]): DesignItem {
  assertRoom(model, 1);
  const item: DesignItem = {
    id: newId(model, 'template'),
    kind: 'template',
    size: [...template.size],
    pos: [at[0], at[1], template.size[2] / 2],
    rot: [0, 0, 0],
    props: { ref: template.ref },
  };
  tidyItem(item);
  model.items.push(item);
  return item;
}

/**
 * Adds the hole a template needs through a wall (the passage of a connector, a
 * screw…), where the template stands now. `shape` is given in the template's
 * own frame. The hole is an ordinary one: it digs once grouped with a solid.
 */
export function addOpening(
  model: DesignModel,
  template: DesignItem,
  shape: { kind: 'box' | 'cylinder'; size: Vec3; pos: Vec3; rot: Vec3 },
  name?: string,
): DesignItem {
  assertRoom(model, 1);
  const turn = rotationOf(template.rot);
  const item: DesignItem = {
    id: newId(model, shape.kind),
    kind: shape.kind,
    ...(name ? { name: name.slice(0, 60) } : {}),
    hole: true,
    size: [...shape.size],
    pos: add(template.pos, rotate(turn, shape.pos)),
    rot: anglesOf(multiply(turn, rotationOf(shape.rot))),
  };
  tidyItem(item);
  model.items.push(item);
  return item;
}

/** Templates in a row along X, `gap` millimetres apart, centred on the origin: the parts of a circuit, to design around. */
export function rowOfTemplates(templates: TemplateShape[], gap = 10): DesignModel {
  const model = emptyModel();
  const kept = templates.slice(0, MAX_DESIGN_ITEMS);
  const width = kept.reduce((sum, template) => sum + template.size[0], 0) + gap * Math.max(0, kept.length - 1);
  let x = -width / 2;
  for (const template of kept) {
    addTemplate(model, template, [round(x + template.size[0] / 2), 0]);
    x += template.size[0] + gap;
  }
  return model;
}

/** Removes items and everything inside them. Locked ones stay. */
export function removeItems(model: DesignModel, ids: string[]): void {
  const free = ids.filter(id => !itemOf(model, id)?.locked);
  const gone = withDescendants(model, free);
  model.items = model.items.filter(item => !gone.has(item.id));
  dropUnusedMeshes(model);
}

/** Copies items and what they hold, moved by `offset`. Returns the ids of the copies, in the same order. */
export function duplicateItems(model: DesignModel, ids: string[], offset: Vec3 = [0, 0, 0]): string[] {
  const all = withDescendants(model, ids);
  assertRoom(model, all.size);
  const renamed = new Map<string, string>();
  const copies: DesignItem[] = [];
  for (const item of model.items) {
    if (!all.has(item.id)) continue;
    const copy = clone(item);
    copy.id = newId({ ...model, items: [...model.items, ...copies] }, item.kind);
    renamed.set(item.id, copy.id);
    copies.push(copy);
  }
  for (const copy of copies) {
    if (copy.parent && renamed.has(copy.parent)) copy.parent = renamed.get(copy.parent);
    else {
      copy.pos = add(copy.pos, offset);
      tidyItem(copy);
    }
  }
  model.items.push(...copies);
  return ids.map(id => renamed.get(id)!).filter(Boolean);
}

/**
 * Makes one object of several: its solids are added together and its holes dug
 * into them. `box` is the room the result takes, as measured by the kernel
 * (`groupBox`). Returns the group, or null when there is nothing to group.
 */
export function groupItems(model: DesignModel, ids: string[], box: DesignBox): DesignItem | null {
  const members = topLevel(model).filter(item => ids.includes(item.id) && item.kind !== 'template' && !item.locked);
  if (members.length < 2) return null;
  if (Math.max(...members.map(item => depthOf(model, item.id))) + 1 > MAX_DESIGN_DEPTH) throw new DesignLimitError('too-deep');
  assertRoom(model, 1);
  const centre = roundVec(boxCentre(box));
  const size = roundVec(boxSize(box).map(v => Math.max(MIN_DESIGN_SIZE, v)) as Vec3);
  // Objects too far apart would make a group larger than anything may be.
  if (size.some(v => v > MAX_DESIGN_SIZE)) throw new DesignLimitError('too-large');
  const firstSolid = members.find(item => !item.hole);
  const group: DesignItem = {
    id: newId(model, 'group'),
    kind: 'group',
    size,
    pos: centre,
    rot: [0, 0, 0],
    // Only holes: the group is a hole too, a more complicated one.
    ...(firstSolid ? { color: firstSolid.color } : { hole: true }),
    props: { base: [...size] },
  };
  for (const member of members) {
    member.parent = group.id;
    member.pos = roundVec(sub(member.pos, centre));
  }
  // The group takes the place of its first member in the list.
  const at = model.items.indexOf(members[0]!);
  model.items.splice(at, 0, group);
  return group;
}

/**
 * Takes a group apart: its children come back where they are seen. A group that
 * was stretched gives each child its share of the stretch, exactly when the
 * child is not tilted inside the group, and as close as a box can be otherwise.
 * Returns the ids of the children.
 */
export function ungroupItems(model: DesignModel, id: string): string[] {
  const group = itemOf(model, id);
  if (!group || group.kind !== 'group' || group.locked) return [];
  const base = group.props?.base ?? group.size;
  const stretch: Vec3 = [group.size[0] / base[0], group.size[1] / base[1], group.size[2] / base[2]];
  const turn = rotationOf(group.rot);
  const children = childrenOf(model, id);
  for (const child of children) {
    const inside = rotationOf(child.rot);
    // How much each of the child's own axes was stretched.
    const grown = [0, 1, 2].map((axis) => {
      const along: Vec3 = [inside[0][axis]! * stretch[0], inside[1][axis]! * stretch[1], inside[2][axis]! * stretch[2]];
      return Math.hypot(...along);
    }) as Vec3;
    if (child.kind === 'group' && child.props?.base === undefined) child.props = { ...child.props, base: [...child.size] };
    child.size = [child.size[0] * grown[0], child.size[1] * grown[1], child.size[2] * grown[2]];
    child.pos = add(group.pos, rotate(turn, [child.pos[0] * stretch[0], child.pos[1] * stretch[1], child.pos[2] * stretch[2]]));
    child.rot = anglesOf(multiply(turn, inside));
    if (group.parent) child.parent = group.parent;
    else delete child.parent;
    tidyItem(child);
  }
  model.items = model.items.filter(item => item.id !== id);
  return children.map(child => child.id);
}

export type AlignMode = 'min' | 'centre' | 'max';

/**
 * Lines items up along an axis: on the lowest side, the middle or the highest
 * side of the room they take together. `boxes` are their boxes, by id.
 */
export function alignItems(model: DesignModel, ids: string[], boxes: Record<string, DesignBox>, axis: 0 | 1 | 2, mode: AlignMode): void {
  const items = topLevel(model).filter(item => ids.includes(item.id) && boxes[item.id]);
  const all = unionBox(items.map(item => boxes[item.id]));
  if (!all || items.length < 2) return;
  const place = (box: DesignBox) => mode === 'min' ? box.min[axis] : mode === 'max' ? box.max[axis] : (box.min[axis] + box.max[axis]) / 2;
  const target = place(all);
  for (const item of items) {
    if (item.locked) continue;
    item.pos[axis] = round(item.pos[axis] + target - place(boxes[item.id]!));
    tidyItem(item);
  }
}

/** Puts items down on the workplane (or lifts those that go through it). */
export function dropItems(model: DesignModel, ids: string[], boxes: Record<string, DesignBox>): void {
  for (const item of topLevel(model)) {
    const box = boxes[item.id];
    if (!ids.includes(item.id) || !box || item.locked) continue;
    item.pos[2] = round(item.pos[2] - box.min[2]);
    tidyItem(item);
  }
}

/** Moves the top-level items by `delta`. */
export function moveItems(model: DesignModel, ids: string[], delta: Vec3): void {
  for (const item of topLevel(model)) {
    if (!ids.includes(item.id) || item.locked) continue;
    item.pos = add(item.pos, delta);
    tidyItem(item);
  }
}

// ------------------------------------------------------------------ Checking

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isVec = (value: unknown, min: number, max: number): value is Vec3 =>
  Array.isArray(value) && value.length === 3 && value.every(v => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max);

/** The points that pull a curve may be out of the object, not far. */
const isSketchPoint = (value: unknown): value is SketchPoint =>
  Array.isArray(value) && (value.length === 2 || (value.length === 3 && value[2] === 1))
  && [value[0], value[1]].every(v => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 20);

/** Reads triangles that cannot be trusted, by name. Null when one is not right, or when they weigh too much together. */
export function checkMeshes(value: unknown): Record<string, string> | null {
  if (!isObject(value)) return null;
  const entries = Object.entries(value);
  if (entries.length > MAX_DESIGN_ITEMS || !entries.every(([, text]) => typeof text === 'string')) return null;
  if (meshesSize(value as Record<string, string>) > MAX_MESHES_CHARS) return null;
  // Their name is made from their content: nobody can give the name of others to something else.
  return entries.every(([name, text]) => isMesh(text) && meshName(text) === name) ? Object.fromEntries(entries) as Record<string, string> : null;
}

/** Why a model cannot be kept, or null when it can: its list of items, and the weight of its triangles. */
export function modelProblem(model: DesignModel): string | null {
  if (model.meshes && meshesSize(model.meshes) > MAX_MESHES_CHARS) return 'too-heavy';
  return itemsProblem(model.items);
}

/**
 * Reads one item of a document that cannot be trusted. Returns a clean copy
 * with only the known fields, or null. `refs` are the templates that exist.
 */
export function checkItem(value: unknown, refs?: ReadonlySet<string>): DesignItem | null {
  if (!isObject(value)) return null;
  const { id, kind, name, parent, hole, size, pos, rot, color, locked, props } = value;
  if (typeof id !== 'string' || !/^[\w-]{1,24}$/.test(id)) return null;
  if (typeof kind !== 'string' || !DESIGN_KINDS.includes(kind as DesignItemKind)) return null;
  if (!isVec(size, MIN_DESIGN_SIZE, MAX_DESIGN_SIZE) || !isVec(pos, -MAX_DESIGN_DISTANCE, MAX_DESIGN_DISTANCE) || !isVec(rot, -360, 360)) return null;
  const item: DesignItem = { id, kind: kind as DesignItemKind, size: [...size], pos: [...pos], rot: [...rot] };
  if (name !== undefined) {
    if (typeof name !== 'string' || name.length > 60) return null;
    if (name) item.name = name;
  }
  if (parent !== undefined) {
    if (typeof parent !== 'string' || !/^[\w-]{1,24}$/.test(parent) || parent === id) return null;
    item.parent = parent;
  }
  if (hole !== undefined) {
    if (typeof hole !== 'boolean') return null;
    if (hole) item.hole = true;
  }
  if (locked !== undefined) {
    if (typeof locked !== 'boolean') return null;
    if (locked) item.locked = true;
  }
  if (color !== undefined) {
    if (typeof color !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(color)) return null;
    item.color = color;
  }
  if (props !== undefined) {
    if (!isObject(props)) return null;
    const clean: NonNullable<DesignItem['props']> = {};
    if (props.sides !== undefined) {
      if (typeof props.sides !== 'number' || !Number.isInteger(props.sides) || props.sides < 0 || props.sides > 64 || props.sides === 1 || props.sides === 2) return null;
      clean.sides = props.sides;
    }
    if (props.wall !== undefined) {
      if (typeof props.wall !== 'number' || !(props.wall >= MIN_DESIGN_SIZE) || props.wall > MAX_DESIGN_SIZE) return null;
      clean.wall = props.wall;
    }
    if (props.top !== undefined) {
      if (typeof props.top !== 'number' || !(props.top >= 0) || props.top > 1) return null;
      clean.top = props.top;
    }
    if (props.ref !== undefined) {
      if (typeof props.ref !== 'string' || !/^[\w-]{1,40}$/.test(props.ref) || (refs && !refs.has(props.ref))) return null;
      clean.ref = props.ref;
    }
    if (props.base !== undefined) {
      if (!isVec(props.base, MIN_DESIGN_SIZE, MAX_DESIGN_SIZE)) return null;
      clean.base = [...props.base];
    }
    if (props.text !== undefined) {
      // eslint-disable-next-line no-control-regex -- control characters are what is refused
      if (typeof props.text !== 'string' || !props.text.trim() || props.text.length > MAX_DESIGN_TEXT || /[\u0000-\u001f\u007f]/.test(props.text)) return null;
      clean.text = props.text;
    }
    if (props.points !== undefined) {
      const { points } = props;
      if (!Array.isArray(points) || points.length < 3 || points.length > MAX_SKETCH_POINTS || !points.every(isSketchPoint)) return null;
      clean.points = points.map(point => [...point] as SketchPoint);
    }
    if (props.mesh !== undefined) {
      if (typeof props.mesh !== 'string' || !/^m[a-z0-9]{1,20}$/.test(props.mesh)) return null;
      clean.mesh = props.mesh;
    }
    if (Object.keys(clean).length) item.props = clean;
  }
  if (item.kind === 'template' && !item.props?.ref) return null;
  if (item.kind === 'text' && !item.props?.text) return null;
  if (item.kind === 'sketch' && !item.props?.points) return null;
  if (item.kind === 'mesh' && !item.props?.mesh) return null;
  return item;
}

/**
 * Why a list of items cannot be a model, or null when it can: ids used once,
 * every parent an existing group, no group inside itself or too deep.
 */
export function itemsProblem(items: DesignItem[]): string | null {
  if (items.length > MAX_DESIGN_ITEMS) return 'too-many-items';
  const byId = new Map<string, DesignItem>();
  for (const item of items) {
    if (byId.has(item.id)) return 'duplicate-id';
    byId.set(item.id, item);
  }
  for (const item of items) {
    let depth = 0;
    for (let at: DesignItem | undefined = item; at?.parent; depth++) {
      const parent = byId.get(at.parent);
      if (!parent || parent.kind !== 'group') return 'bad-parent';
      if (depth >= MAX_DESIGN_DEPTH) return 'too-deep';
      at = parent;
    }
  }
  return null;
}

/** Reads a whole document that cannot be trusted. Returns a clean copy, or the reason it is refused. */
export function checkModel(value: unknown, refs?: ReadonlySet<string>): { model: DesignModel } | { problem: string } {
  if (!isObject(value) || value.format !== 1 || value.unit !== 'mm') return { problem: 'bad-format' };
  if (!Array.isArray(value.items)) return { problem: 'bad-items' };
  if (value.items.length > MAX_DESIGN_ITEMS) return { problem: 'too-many-items' };
  const items: DesignItem[] = [];
  for (const raw of value.items) {
    const item = checkItem(raw, refs);
    if (!item) return { problem: 'bad-item' };
    items.push(item);
  }
  const problem = itemsProblem(items);
  if (problem) return { problem };
  const model: DesignModel = { format: 1, unit: 'mm', items };
  if (value.meshes !== undefined) {
    const meshes = checkMeshes(value.meshes);
    if (!meshes) return { problem: 'bad-mesh' };
    model.meshes = meshes;
    dropUnusedMeshes(model);
  }
  return { model };
}
