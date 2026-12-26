/* eslint-disable @typescript-eslint/no-explicit-any -- untrusted JSON is validated field by field */
import type { DesignItem } from '../../../types/design';
import { MAX_DESIGN_ITEMS } from '../../../types/design';
import { designEventOk, designUiOk, isPointer } from '../course/check';
import type { DesignPointer, DesignUiState, ModelPatch } from '../course/types';
import { checkItem, checkMeshes, checkModel } from '../model';
import { TEMPLATE_REFS } from '../templates';
import type { DesignLiveOp, DesignLiveStage, DesignLiveTouch } from './protocol';

/**
 * What a browser sent during a live of the 3D workshop, checked by the server
 * before anyone else receives it. Each function returns a clean copy, or null.
 */

const isObject = (value: unknown): value is Record<string, any> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isId = (value: unknown): value is string => typeof value === 'string' && /^[\w-]{1,24}$/.test(value);

export function checkDesignOp(op: unknown): DesignLiveOp | null {
  if (!isObject(op) || op.k !== 'step' || !isObject(op.step)) return null;
  const { s = [], d = [] } = op.step;
  if (!Array.isArray(s) || !Array.isArray(d) || s.length > MAX_DESIGN_ITEMS || d.length > MAX_DESIGN_ITEMS || !d.every(isId)) return null;
  const items = s.map(item => checkItem(item, TEMPLATE_REFS));
  if (items.includes(null)) return null;
  const meshes = op.step.m === undefined ? {} : checkMeshes(op.step.m);
  if (!meshes) return null;
  const step: ModelPatch = { ...(Object.keys(meshes).length ? { m: meshes } : {}), ...(s.length ? { s: items as DesignItem[] } : {}), ...(d.length ? { d } : {}) };
  return { k: 'step', step };
}

function cleanPointer(pointer: unknown): DesignPointer | null {
  if (!isObject(pointer) || !isPointer(pointer)) return null;
  if (Array.isArray(pointer.p)) return { p: [pointer.p[0], pointer.p[1], pointer.p[2]] };
  return { on: String(pointer.on), x: Number(pointer.x), y: Number(pointer.y) };
}

export function checkDesignTouch(touch: unknown): DesignLiveTouch | null {
  return isObject(touch) ? { pointer: cleanPointer(touch.pointer) } : null;
}

/** A whole workshop, sent when a live starts or when a learner shares their model. */
export function checkDesignStage(stage: unknown): DesignLiveStage | null {
  if (!isObject(stage) || !isObject(stage.state) || !designUiOk(stage.state.ui)) return null;
  const checked = checkModel(stage.state.model, TEMPLATE_REFS);
  if ('problem' in checked) return null;
  const { selection, camera, tool, pointer, draft, measure, desk, peers } = stage.state.ui as DesignUiState;
  return {
    state: {
      model: checked.model,
      ui: { selection, camera, tool, pointer, ...(draft ? { draft } : {}), ...(measure ? { measure } : {}), ...(desk ? { desk } : {}), ...(peers ? { peers } : {}) },
    },
  };
}

/** Events have the shape of a recording's, and are checked in the same way. */
export function checkDesignEvents(events: unknown): boolean {
  return Array.isArray(events) && events.length <= 5000 && events.every(event => designEventOk(event) && Number.isFinite((event as { t?: unknown }).t));
}
