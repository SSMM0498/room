<template>
  <div ref="host" class="relative w-full h-full overflow-hidden select-none touch-none bg-page" @contextmenu.prevent>
    <canvas
      ref="canvas"
      class="block w-full h-full outline-none"
      :class="{ 'cursor-crosshair': tool === 'measure' }"
      data-testid="design-canvas"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="onPointerUp"
      @pointerleave="emit('pointer', null)"
    />
    <div
      v-for="label in labels"
      :key="label.id"
      class="absolute pointer-events-none -translate-x-1/2 -translate-y-1/2 px-1.5 py-0.5 rounded text-[11px] font-mono whitespace-nowrap shadow-sm"
      :class="label.tone === 'measure' ? 'bg-amber-500 text-white' : 'bg-gray-900/80 text-white'"
      :style="{ left: `${label.x}px`, top: `${label.y}px` }"
      :data-testid="`design-label-${label.id}`"
    >
      {{ label.text }}
    </div>
    <!-- The instructor's pointer while a course is replayed, where it touches the scene. -->
    <svg
      v-if="cursorPlace"
      class="absolute left-0 top-0 z-10 size-8 overflow-visible pointer-events-none transition-transform duration-50 ease-linear motion-reduce:transition-none"
      :style="{ transform: `translate(${cursorPlace.x}px, ${cursorPlace.y}px)` }"
      data-testid="design-ghost-pointer" aria-hidden="true"
    >
      <circle r="14" fill="rgba(43, 127, 255, 0.18)" />
      <arduino-ghost-click v-if="cursor?.click" :click="cursor.click" />
      <path d="M0 0 L0 17 L4.6 12.8 L7.6 19.6 L10.4 18.4 L7.4 11.6 L13.2 11.4 Z" fill="#155dfc" stroke="#fff" stroke-width="1.2" stroke-linejoin="round" />
    </svg>
    <!-- Those who take part in a live with the instructor. -->
    <svg
      v-for="peer in peerPlaces" :key="peer.id"
      class="absolute left-0 top-0 z-10 size-8 overflow-visible pointer-events-none transition-transform duration-50 ease-linear motion-reduce:transition-none"
      :style="{ transform: `translate(${peer.x}px, ${peer.y}px)` }"
      data-testid="design-peer-pointer" aria-hidden="true"
    >
      <path d="M0 0 L0 17 L4.6 12.8 L7.6 19.6 L10.4 18.4 L7.4 11.6 L13.2 11.4 Z" :fill="peer.colour" stroke="#fff" stroke-width="1.2" stroke-linejoin="round" />
      <arduino-pointer-name :name="peer.name" :colour="peer.colour" />
    </svg>
    <slot />
  </div>
</template>

<script setup lang="ts">
import type { WorkshopInset } from '~/utils/workshop-ui';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { DesignItem, DesignModel, DesignShapeKind, Vec3 } from '~/types/design';
import { MIN_DESIGN_SIZE } from '~/types/design';
import type { DesignKernel } from '~/lib/design/kernel';
import { itemOf, round, shapeOf, topLevel } from '~/lib/design/model';
import { templateOf } from '~/lib/design/templates';

/**
 * The 3D view of the workshop: shows a model, and turns what the mouse does into
 * changes of it. It keeps nothing of the model: every change is asked for
 * (`change`) and comes back through `model`.
 *
 * Left button on an object: pick it, or drag it over the workplane. On nothing:
 * turn the view. Right button: slide the view. Wheel: zoom.
 */

export type DesignTool = 'move' | 'rotate' | 'size' | 'measure';
export interface ItemChange { id: string; pos?: Vec3; rot?: Vec3; size?: Vec3 }
/** Where the view is looked at from (`p`) and what it looks at (`t`). */
export interface DesignCamera { p: Vec3; t: Vec3 }
/** A shape of the list, or the template `ref`, on its way to the workplane. */
export interface DesignDraft { kind: DesignShapeKind | 'template'; ref?: string; at: [number, number]; hole?: boolean }
/** Something to point at in the scene: someone's pointer, with a name. */
export interface DesignMarker { id: string; at: Vec3; text: string; color: string }

const props = withDefaults(defineProps<{
  model: DesignModel;
  kernel: DesignKernel;
  selection: string[];
  tool?: DesignTool;
  /** Step of the moves and sizes, in millimetres. */
  snap?: number;
  /** Step of the rotations, in degrees. */
  angleSnap?: number;
  /** Nothing can be picked or changed: the view only shows. */
  readonly?: boolean;
  dark?: boolean;
  /** A shape being brought from the list, not in the model yet. */
  draft?: DesignDraft | null;
  /** The two ends of the ruler. */
  measure?: { a: Vec3; b?: Vec3 } | null;
  markers?: DesignMarker[];
  /** Someone else's pointer in the scene (a course being replayed); `click` changes at each press. */
  cursor?: { at: Vec3; click: number } | null;
  /** The other people taking part in a live, where they point in the scene. */
  peers?: Array<{ id: string; name: string; colour: string; at: Vec3 }>;
  /** Side of the printer's plate drawn on the workplane. */
  plate?: number;
  /** What the panels floating over the view hide of it: what it looks at is centred in the rest. */
  inset?: WorkshopInset;
}>(), { tool: 'move', snap: 1, angleSnap: 15, readonly: false, dark: false, draft: null, measure: null, markers: () => [], cursor: null, peers: () => [], plate: 220, inset: undefined });

const emit = defineEmits<{
  select: [ids: string[]];
  /** `drag`: while the mouse is held. `end`: it was released, the change is complete. */
  change: [changes: ItemChange[], phase: 'drag' | 'end'];
  /** Where the mouse is in the scene, or null when it left. */
  pointer: [at: Vec3 | null];
  press: [at: Vec3];
  camera: [view: DesignCamera];
  measure: [at: Vec3];
}>();

const host = ref<HTMLDivElement>();
const canvas = ref<HTMLCanvasElement>();
const cursorPlace = ref<{ x: number; y: number } | null>(null);
const peerPlaces = ref<Array<{ id: string; name: string; colour: string; x: number; y: number }>>([]);
const labels = ref<Array<{ id: string; x: number; y: number; text: string; tone: 'size' | 'measure' | 'name' }>>([]);

const SELECTED = 0x2563eb;
const DEG = 180 / Math.PI;

let renderer: THREE.WebGLRenderer | null = null;
let observer: ResizeObserver | null = null;
const scene = new THREE.Scene();
// The angle of the view. On a screen higher than wide it opens, so that a course
// recorded on a computer keeps its objects on a phone.
const FOV = 40;
const LEAST_ASPECT = 1.25;
const camera = new THREE.PerspectiveCamera(FOV, 1, 1, 20_000);
camera.up.set(0, 0, 1);
camera.position.set(140, -210, 170);
let orbit: OrbitControls | null = null;
let gizmo: TransformControls | null = null;
const pivot = new THREE.Object3D();
const root = new THREE.Group();
const ground = new THREE.Group();
const extras = new THREE.Group();
scene.add(root, ground, extras, pivot);

interface Shared { geometry: THREE.BufferGeometry; edges: THREE.BufferGeometry }
interface Node { group: THREE.Group; mesh: THREE.Mesh; lines: THREE.LineSegments; key: string }
const shared = new Map<string, Shared>();
const nodes = new Map<string, Node>();

// ------------------------------------------------------------------ Drawing

let frame = 0;
function render() {
  if (frame || !renderer) return;
  frame = requestAnimationFrame(() => {
    frame = 0;
    if (!renderer) return;
    renderer.render(scene, camera);
    placeLabels();
  });
}

function geometryOf(key: string, positions: Float32Array, index: Uint32Array): Shared {
  let made = shared.get(key);
  if (!made) {
    const raw = new THREE.BufferGeometry();
    raw.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    raw.setIndex(new THREE.BufferAttribute(index, 1));
    // Flat faces stay flat and round ones look round.
    const geometry = positions.length ? toCreasedNormals(raw, Math.PI / 5) : raw;
    made = { geometry, edges: new THREE.EdgesGeometry(raw, 28) };
    if (geometry !== raw) raw.dispose();
    geometry.computeBoundingSphere();
    shared.set(key, made);
  }
  return made;
}

function dropUnusedGeometry() {
  const used = new Set([...nodes.values()].map(node => node.key));
  if (draftNode) used.add(draftNode.key);
  for (const [key, made] of shared) {
    if (used.has(key)) continue;
    made.geometry.dispose();
    made.edges.dispose();
    shared.delete(key);
  }
}

function makeNode(id: string): Node {
  const mesh = new THREE.Mesh(undefined, new THREE.MeshStandardMaterial({ roughness: 0.75, metalness: 0.05 }));
  mesh.userData.id = id;
  const lines = new THREE.LineSegments(undefined, new THREE.LineBasicMaterial({ transparent: true }));
  const group = new THREE.Group();
  group.add(mesh, lines);
  return { group, mesh, lines, key: '' };
}

function dress(node: Node, item: DesignItem, selected: boolean) {
  const material = node.mesh.material as THREE.MeshStandardMaterial;
  const ghost = item.hole || item.kind === 'template';
  material.color.set(item.kind === 'template' ? 0x10b981 : item.hole ? 0x94a3b8 : (item.color ?? '#3b82f6'));
  material.transparent = ghost;
  material.opacity = item.kind === 'template' ? 0.45 : item.hole ? 0.4 : 1;
  material.depthWrite = !ghost;
  material.emissive.set(selected ? SELECTED : 0x000000);
  material.emissiveIntensity = selected ? 0.25 : 0;
  material.needsUpdate = true;
  const line = node.lines.material as THREE.LineBasicMaterial;
  line.color.set(selected ? SELECTED : props.dark ? 0x0f172a : 0x1e293b);
  line.opacity = selected ? 1 : 0.35;
  node.mesh.renderOrder = ghost ? 1 : 0;
}

function place(group: THREE.Object3D, item: Pick<DesignItem, 'pos' | 'rot'>) {
  group.position.set(...item.pos);
  group.rotation.set(item.rot[0] / DEG, item.rot[1] / DEG, item.rot[2] / DEG, 'ZYX');
}

/** Shows the model as it is now. */
function sync() {
  const seen = new Set<string>();
  const selected = new Set(props.selection);
  for (const item of topLevel(props.model)) {
    const built = props.kernel.build(props.model, item);
    let node = nodes.get(item.id);
    if (!node) {
      node = makeNode(item.id);
      nodes.set(item.id, node);
      root.add(node.group);
    }
    if (node.key !== built.key) {
      const made = geometryOf(built.key, built.positions, built.index);
      node.mesh.geometry = made.geometry;
      node.lines.geometry = made.edges;
      node.key = built.key;
    }
    place(node.group, item);
    dress(node, item, selected.has(item.id));
    seen.add(item.id);
  }
  for (const [id, node] of nodes) {
    if (seen.has(id)) continue;
    root.remove(node.group);
    (node.mesh.material as THREE.Material).dispose();
    (node.lines.material as THREE.Material).dispose();
    nodes.delete(id);
  }
  dropUnusedGeometry();
  props.kernel.sweep();
  if (!gizmoDrag) placeGizmo();
  render();
}

function drawGround() {
  ground.clear();
  const half = props.plate / 2;
  const plate = new THREE.Mesh(
    new THREE.PlaneGeometry(props.plate, props.plate),
    new THREE.MeshBasicMaterial({ color: props.dark ? 0x1e293b : 0xe0f2fe, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false }),
  );
  plate.position.z = -0.02;
  plate.renderOrder = -2;
  const lines = (step: number, color: number, opacity: number) => {
    const points: number[] = [];
    for (let at = -half; at <= half + 1e-6; at += step) points.push(at, -half, 0, at, half, 0, -half, at, 0, half, at, 0);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    const grid = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
    grid.renderOrder = -1;
    return grid;
  };
  const axis = (to: Vec3, color: number) => {
    const geometry = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(...to)]);
    return new THREE.Line(geometry, new THREE.LineBasicMaterial({ color, depthWrite: false }));
  };
  ground.add(
    plate,
    lines(10, props.dark ? 0x475569 : 0x7dd3fc, 0.5),
    lines(props.plate, props.dark ? 0x94a3b8 : 0x0284c7, 0.9),
    axis([half, 0, 0], 0xef4444),
    axis([0, half, 0], 0x22c55e),
  );
  // The colour of the page (--ds-bg-page): the view has no edge.
  scene.background = new THREE.Color(props.dark ? 0x0b111d : 0xf4f5f7);
}

// ------------------------------------------------------------------ Draft, ruler, labels

let draftNode: Node | null = null;
function drawDraft() {
  if (draftNode) {
    extras.remove(draftNode.group);
    (draftNode.mesh.material as THREE.Material).dispose();
    (draftNode.lines.material as THREE.Material).dispose();
    draftNode = null;
  }
  const draft = props.draft;
  const shape = draft && (draft.kind === 'template'
    ? { size: templateOf(draft.ref)?.size, props: { ref: draft.ref } }
    : shapeOf(draft.kind));
  if (draft && shape?.size) {
    const item: DesignItem = { id: 'draft', kind: draft.kind, size: shape.size, pos: [draft.at[0], draft.at[1], shape.size[2] / 2], rot: [0, 0, 0], props: shape.props };
    const built = props.kernel.build({ format: 1, unit: 'mm', items: [item] }, item);
    const made = geometryOf(built.key, built.positions, built.index);
    draftNode = makeNode('draft');
    draftNode.key = built.key;
    draftNode.mesh.geometry = made.geometry;
    draftNode.lines.geometry = made.edges;
    place(draftNode.group, item);
    dress(draftNode, { ...item, hole: true }, true);
    extras.add(draftNode.group);
  }
  render();
}

let ruler: THREE.Line | null = null;
function drawRuler() {
  if (ruler) {
    extras.remove(ruler);
    ruler.geometry.dispose();
    (ruler.material as THREE.Material).dispose();
    ruler = null;
  }
  const measure = props.measure;
  if (measure?.b) {
    const geometry = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(...measure.a), new THREE.Vector3(...measure.b)]);
    ruler = new THREE.Line(geometry, new THREE.LineBasicMaterial({ color: 0xf59e0b, depthTest: false }));
    ruler.renderOrder = 5;
    extras.add(ruler);
  }
  render();
}

const millimetres = (value: number) => String(Math.round(value * 100) / 100);

function placeLabels() {
  const el = host.value;
  if (!el) return;
  const next: typeof labels.value = [];
  const put = (id: string, at: Vec3, text: string, tone: 'size' | 'measure' | 'name') => {
    const v = new THREE.Vector3(...at).project(camera);
    if (v.z > 1 || v.z < -1) return;
    next.push({ id, x: ((v.x + 1) / 2) * el.clientWidth, y: ((1 - v.y) / 2) * el.clientHeight, text, tone });
  };
  if (props.selection.length === 1 && !props.draft) {
    const item = itemOf(props.model, props.selection[0]!);
    const box = item && props.kernel.boxOf(props.model, item);
    if (item && box) {
      put('size', [(box.min[0] + box.max[0]) / 2, (box.min[1] + box.max[1]) / 2, box.max[2] + 12], `${millimetres(item.size[0])} × ${millimetres(item.size[1])} × ${millimetres(item.size[2])} mm`, 'size');
    }
  }
  const measure = props.measure;
  if (measure?.b) {
    const [a, b] = [measure.a, measure.b];
    put('measure', [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], `${millimetres(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]))} mm`, 'measure');
  } else if (measure) {
    put('measure', measure.a, '•', 'measure');
  }
  for (const marker of props.markers) put(`m-${marker.id}`, marker.at, marker.text, 'name');
  labels.value = next;
  const placeOf = (at: Vec3) => {
    const seen = new THREE.Vector3(...at).project(camera);
    return Math.abs(seen.z) <= 1 ? { x: ((seen.x + 1) / 2) * el.clientWidth, y: ((1 - seen.y) / 2) * el.clientHeight } : null;
  };
  cursorPlace.value = props.cursor ? placeOf(props.cursor.at) : null;
  if (props.peers.length || peerPlaces.value.length) {
    peerPlaces.value = props.peers.flatMap(({ at, ...peer }) => {
      const place = placeOf(at);
      return place ? [{ ...peer, ...place }] : [];
    });
  }
}

// ------------------------------------------------------------------ Pointing

const raycaster = new THREE.Raycaster();

function rayAt(clientX: number, clientY: number): THREE.Ray | null {
  const el = canvas.value;
  if (!el) return null;
  const rect = el.getBoundingClientRect();
  if (!rect.width || !rect.height) return null;
  raycaster.setFromCamera(new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1), camera);
  return raycaster.ray;
}

/** Where the mouse points on the horizontal plane at height `z`. */
function onPlane(clientX: number, clientY: number, z = 0): THREE.Vector3 | null {
  const ray = rayAt(clientX, clientY);
  if (!ray) return null;
  const hit = ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), -z), new THREE.Vector3());
  // Looking along the plane sends the point to the horizon.
  return hit && hit.length() < 5000 ? hit : null;
}

function objectAt(clientX: number, clientY: number): { id: string; point: THREE.Vector3 } | null {
  if (!rayAt(clientX, clientY)) return null;
  const hits = raycaster.intersectObjects([...nodes.values()].map(node => node.mesh), false);
  const hit = hits[0];
  return hit ? { id: hit.object.userData.id as string, point: hit.point } : null;
}

const toVec = (v: THREE.Vector3): Vec3 => [round(v.x), round(v.y), round(v.z)];
const snapTo = (value: number, step: number) => step > 0 ? Math.round(value / step) * step : value;

interface Press {
  x: number;
  y: number;
  /** The object under the mouse, and where it was touched. */
  hit: { id: string; point: THREE.Vector3 } | null;
  shift: boolean;
  moved: boolean;
  /** The objects being dragged, with where they were. */
  drag: Array<{ id: string; pos: Vec3 }> | null;
}
let press: Press | null = null;

function onPointerDown(event: PointerEvent) {
  if (event.button !== 0 || gizmoDrag || gizmo?.axis) return;
  const hit = objectAt(event.clientX, event.clientY);
  press = { x: event.clientX, y: event.clientY, hit, shift: event.shiftKey || event.metaKey || event.ctrlKey, moved: false, drag: null };
  const at = hit?.point ?? onPlane(event.clientX, event.clientY);
  if (at) emit('press', toVec(at));
  // On an object, the mouse moves the object and not the view.
  if (hit && !props.readonly && props.tool !== 'measure' && orbit) {
    orbit.enabled = false;
    canvas.value?.setPointerCapture(event.pointerId);
  }
}

function onPointerMove(event: PointerEvent) {
  if (!press) {
    // Also while a handle is pulled, or a shape brought from the list: a course shows where the mouse goes.
    const at = objectAt(event.clientX, event.clientY)?.point ?? onPlane(event.clientX, event.clientY);
    emit('pointer', at ? toVec(at) : null);
    return;
  }
  if (!press.moved && Math.hypot(event.clientX - press.x, event.clientY - press.y) < 4) return;
  press.moved = true;
  const hit = press.hit;
  if (!hit || props.readonly || props.tool === 'measure') return;
  if (!press.drag) {
    // Dragging something that is not picked picks it, alone.
    const ids = props.selection.includes(hit.id) ? props.selection : [hit.id];
    if (ids !== props.selection) emit('select', ids);
    press.drag = ids.map(id => itemOf(props.model, id)).filter((item): item is DesignItem => !!item && !item.locked && !item.parent)
      .map(item => ({ id: item.id, pos: [...item.pos] as Vec3 }));
  }
  const now = onPlane(event.clientX, event.clientY, hit.point.z);
  const lead = press.drag.find(entry => entry.id === hit.id) ?? press.drag[0];
  if (!now || !lead) return;
  // The object under the mouse lands on the grid; the others keep their distance to it.
  const dx = snapTo(lead.pos[0] + now.x - hit.point.x, props.snap) - lead.pos[0];
  const dy = snapTo(lead.pos[1] + now.y - hit.point.y, props.snap) - lead.pos[1];
  emit('change', press.drag.map(entry => ({ id: entry.id, pos: [round(entry.pos[0] + dx), round(entry.pos[1] + dy), entry.pos[2]] })), 'drag');
  emit('pointer', toVec(now));
}

function onPointerUp(event: PointerEvent) {
  const was = press;
  press = null;
  if (orbit && !gizmoDrag) orbit.enabled = true;
  if (!was) return;
  if (canvas.value?.hasPointerCapture(event.pointerId)) canvas.value.releasePointerCapture(event.pointerId);
  if (was.drag) {
    emit('change', [], 'end');
    return;
  }
  if (was.moved) return;
  if (props.tool === 'measure') {
    const at = was.hit?.point ?? onPlane(event.clientX, event.clientY);
    if (at) emit('measure', toVec(at));
    return;
  }
  if (props.readonly) return;
  if (!was.hit) emit('select', []);
  else if (!was.shift) emit('select', [was.hit.id]);
  else emit('select', props.selection.includes(was.hit.id) ? props.selection.filter(id => id !== was.hit!.id) : [...props.selection, was.hit.id]);
}

// ------------------------------------------------------------------ Handles

interface GizmoStart {
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  items: Array<{ id: string; kind: DesignItem['kind']; pos: Vec3; size: Vec3; quaternion: THREE.Quaternion }>;
}
let gizmoDrag: GizmoStart | null = null;

function quaternionOf(rot: Vec3): THREE.Quaternion {
  return new THREE.Quaternion().setFromEuler(new THREE.Euler(rot[0] / DEG, rot[1] / DEG, rot[2] / DEG, 'ZYX'));
}

function picked(): DesignItem[] {
  return props.selection.map(id => itemOf(props.model, id)).filter((item): item is DesignItem => !!item && !item.parent);
}

/** Puts the handles on what is picked, or removes them. */
function placeGizmo() {
  if (!gizmo) return;
  const items = picked();
  const helper = gizmo.getHelper();
  // While a course is watched the handles are there to be seen.
  gizmo.enabled = !props.readonly;
  if (props.tool === 'measure' || items.length === 0 || items.some(item => item.locked) || props.draft) {
    gizmo.detach();
    helper.visible = false;
    return;
  }
  const single = items.length === 1 ? items[0]! : null;
  const sizing = props.tool === 'size' && single && single.kind !== 'template';
  const mode = sizing ? 'scale' : props.tool === 'rotate' ? 'rotate' : 'translate';
  pivot.scale.set(1, 1, 1);
  if (single) {
    pivot.position.set(...single.pos);
    // Sizes follow the object's own axes; moves follow those of the workplane.
    pivot.quaternion.copy(mode === 'translate' ? new THREE.Quaternion() : quaternionOf(single.rot));
  } else {
    const box = new THREE.Box3();
    for (const item of items) {
      const own = props.kernel.boxOf(props.model, item);
      if (own) box.union(new THREE.Box3(new THREE.Vector3(...own.min), new THREE.Vector3(...own.max)));
    }
    if (box.isEmpty()) box.setFromCenterAndSize(new THREE.Vector3(...items[0]!.pos), new THREE.Vector3(1, 1, 1));
    box.getCenter(pivot.position);
    pivot.quaternion.identity();
  }
  pivot.updateMatrixWorld(true);
  gizmo.setMode(mode);
  gizmo.setSpace(mode === 'translate' ? 'world' : 'local');
  gizmo.setTranslationSnap(props.snap > 0 ? props.snap : null);
  gizmo.setRotationSnap(props.angleSnap > 0 ? props.angleSnap / DEG : null);
  gizmo.attach(pivot);
  helper.visible = true;
}

function startGizmoDrag() {
  gizmoDrag = {
    position: pivot.position.clone(),
    quaternion: pivot.quaternion.clone(),
    items: picked().map(item => ({ id: item.id, kind: item.kind, pos: [...item.pos] as Vec3, size: [...item.size] as Vec3, quaternion: quaternionOf(item.rot) })),
  };
}

function onGizmoChange() {
  const start = gizmoDrag;
  if (!start || !gizmo) return;
  const changes: ItemChange[] = [];
  if (gizmo.mode === 'translate') {
    const delta = pivot.position.clone().sub(start.position);
    for (const item of start.items) changes.push({ id: item.id, pos: [round(item.pos[0] + delta.x), round(item.pos[1] + delta.y), round(item.pos[2] + delta.z)] });
  } else if (gizmo.mode === 'rotate') {
    const turn = pivot.quaternion.clone().multiply(start.quaternion.clone().invert());
    for (const item of start.items) {
      const euler = new THREE.Euler().setFromQuaternion(turn.clone().multiply(item.quaternion), 'ZYX');
      const at = new THREE.Vector3(...item.pos).sub(start.position).applyQuaternion(turn).add(start.position);
      changes.push({ id: item.id, pos: toVec(at), rot: [round(euler.x * DEG), round(euler.y * DEG), round(euler.z * DEG)] });
    }
  } else {
    const item = start.items[0]!;
    const step = props.snap > 0 ? props.snap : 0;
    const size = [0, 1, 2].map((axis) => {
      const wanted = item.size[axis]! * Math.abs(pivot.scale.getComponent(axis));
      return Math.max(step || MIN_DESIGN_SIZE, round(snapTo(wanted, step)));
    }) as Vec3;
    // The side it stands on stays where it is: the object grows away from it.
    const shift = new THREE.Vector3((size[0] - item.size[0]) / 2, (size[1] - item.size[1]) / 2, (size[2] - item.size[2]) / 2).applyQuaternion(item.quaternion);
    changes.push({ id: item.id, size, pos: [round(item.pos[0] + shift.x), round(item.pos[1] + shift.y), round(item.pos[2] + shift.z)] });
  }
  emit('change', changes, 'drag');
}

// ------------------------------------------------------------------ The view

function cameraNow(): DesignCamera {
  return { p: toVec(camera.position), t: orbit ? toVec(orbit.target) : [0, 0, 0] };
}

function setCamera(view: DesignCamera) {
  camera.position.set(...view.p);
  orbit?.target.set(...view.t);
  silent = true;
  orbit?.update();
  silent = false;
  render();
}

/** True while the view is moved by the program: nobody is told. */
let silent = false;

/** Shows these objects, or the whole model, or the plate when it is empty. */
function fit(ids?: string[]) {
  const box = new THREE.Box3();
  for (const item of topLevel(props.model)) {
    if (ids?.length && !ids.includes(item.id)) continue;
    const own = props.kernel.boxOf(props.model, item);
    if (own) box.union(new THREE.Box3(new THREE.Vector3(...own.min), new THREE.Vector3(...own.max)));
  }
  if (box.isEmpty()) box.set(new THREE.Vector3(-props.plate / 2.6, -props.plate / 2.6, 0), new THREE.Vector3(props.plate / 2.6, props.plate / 2.6, 30));
  const sphere = box.getBoundingSphere(new THREE.Sphere());
  const distance = Math.max(sphere.radius, 15) / Math.sin((FOV / 2) / DEG) * 1.15;
  const direction = camera.position.clone().sub(orbit?.target ?? new THREE.Vector3()).normalize();
  orbit?.target.copy(sphere.center);
  camera.position.copy(sphere.center).addScaledVector(direction, distance);
  orbit?.update();
  render();
}

export type DesignViewName = 'home' | 'top' | 'front' | 'right';
function lookFrom(name: DesignViewName) {
  const target = orbit?.target ?? new THREE.Vector3();
  const distance = camera.position.distanceTo(target);
  const direction = name === 'top' ? new THREE.Vector3(0, -0.001, 1)
    : name === 'front' ? new THREE.Vector3(0, -1, 0)
      : name === 'right' ? new THREE.Vector3(1, 0, 0)
        : new THREE.Vector3(0.45, -0.68, 0.55);
  camera.position.copy(target).addScaledVector(direction.normalize(), distance);
  orbit?.update();
  render();
}

function resize() {
  const el = host.value;
  if (!el || !renderer || !el.clientWidth || !el.clientHeight) return;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(el.clientWidth, el.clientHeight, false);
  const [width, height] = [el.clientWidth, el.clientHeight];
  const { top, right, bottom, left } = props.inset ?? { top: 0, right: 0, bottom: 0, left: 0 };
  const free = { width: Math.max(80, width - left - right), height: Math.max(80, height - top - bottom) };
  camera.aspect = width / height;
  // The angle is the one of the free part: a course shows the same scene whatever stands around it.
  camera.fov = 2 * Math.atan(Math.tan((FOV / 2) / DEG) * Math.max(1, LEAST_ASPECT / (free.width / free.height)) * height / free.height) * DEG;
  if (props.inset) camera.setViewOffset(width, height, (right - left) / 2, (bottom - top) / 2, width, height);
  camera.updateProjectionMatrix();
  render();
}

/** The picture of the view as it is, as a PNG address. */
function picture(): string | null {
  if (!renderer) return null;
  const helper = gizmo?.getHelper();
  const shown = helper?.visible ?? false;
  if (helper) helper.visible = false;
  renderer.render(scene, camera);
  const url = renderer.domElement.toDataURL('image/png');
  if (helper) helper.visible = shown;
  render();
  return url;
}

onMounted(() => {
  const el = canvas.value!;
  renderer = new THREE.WebGLRenderer({ canvas: el, antialias: true });
  scene.add(new THREE.HemisphereLight(0xffffff, 0x64748b, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.7);
  sun.position.set(-120, -200, 320);
  const fill = new THREE.DirectionalLight(0xffffff, 0.6);
  fill.position.set(200, 150, 100);
  scene.add(sun, fill);

  orbit = new OrbitControls(camera, el);
  orbit.target.set(0, 0, 10);
  orbit.zoomToCursor = true;
  orbit.minDistance = 5;
  orbit.maxDistance = 5000;
  // Not under the workplane: the model is built on it.
  orbit.maxPolarAngle = Math.PI / 2 + 0.25;
  orbit.addEventListener('change', () => {
    render();
    if (!silent) emit('camera', cameraNow());
  });
  orbit.update();

  gizmo = new TransformControls(camera, el);
  gizmo.setSize(0.9);
  gizmo.addEventListener('change', render);
  gizmo.addEventListener('dragging-changed', (event) => {
    const dragging = !!(event as unknown as { value: boolean }).value;
    if (orbit) orbit.enabled = !dragging;
    if (dragging) startGizmoDrag();
    else if (gizmoDrag) {
      gizmoDrag = null;
      emit('change', [], 'end');
      placeGizmo();
    }
  });
  gizmo.addEventListener('objectChange', onGizmoChange);
  scene.add(gizmo.getHelper());

  drawGround();
  resize();
  sync();
  observer = new ResizeObserver(resize);
  observer.observe(host.value!);
});

onBeforeUnmount(() => {
  observer?.disconnect();
  if (frame) cancelAnimationFrame(frame);
  gizmo?.detach();
  gizmo?.dispose();
  orbit?.dispose();
  for (const made of shared.values()) {
    made.geometry.dispose();
    made.edges.dispose();
  }
  shared.clear();
  renderer?.dispose();
  renderer = null;
});

watch(() => props.inset, resize, { flush: 'post' });
watch(() => props.model, sync, { deep: true });
watch(() => [props.selection, props.tool, props.readonly, props.snap, props.angleSnap], sync, { deep: true });
watch(() => props.draft, () => {
  drawDraft();
  placeGizmo();
}, { deep: true });
watch(() => props.measure, drawRuler, { deep: true });
watch(() => props.markers, render, { deep: true });
watch(() => [props.cursor?.at, props.peers], placeLabels);
watch(() => [props.dark, props.plate], () => {
  drawGround();
  sync();
});

defineExpose({
  /** Where a point of the window is on the workplane, or null outside the view. */
  planePoint(clientX: number, clientY: number): [number, number] | null {
    const rect = canvas.value?.getBoundingClientRect();
    if (!rect || clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) return null;
    // Over a panel, or the dock it comes from.
    if (!host.value?.contains(document.elementFromPoint(clientX, clientY))) return null;
    const at = onPlane(clientX, clientY);
    return at ? [snapTo(at.x, props.snap), snapTo(at.y, props.snap)] : null;
  },
  /** The middle of what the view looks at, on the workplane. */
  centre(): [number, number] {
    return orbit ? [snapTo(orbit.target.x, props.snap), snapTo(orbit.target.y, props.snap)] : [0, 0];
  },
  fit,
  lookFrom,
  cameraNow,
  setCamera,
  picture,
});
</script>
