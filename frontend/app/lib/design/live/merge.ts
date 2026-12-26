import type { DesignItem, DesignModel } from '../../../types/design';
import { applyModelPatch, clone, diffModel } from '../course/state';
import type { DesignEvent, ModelPatch } from '../course/types';
import { modelProblem } from '../model';

/**
 * Several people changing one 3D model at the same time.
 *
 * It works as in the Arduino workshop (`lib/arduino/live/merge.ts`): one browser
 * owns the model, the others send it what they change, one step at a time, and
 * see their own change at once. Two people changing the same object: the last
 * change is kept. There is no text to merge.
 */

/** Without the order of the list: a guest who did not know of an object must not remove it by omission. */
function unordered(patch: ModelPatch | null): ModelPatch | null {
  if (!patch) return null;
  const { o: _order, ...rest } = patch;
  return Object.keys(rest).length > 0 ? rest : null;
}

/**
 * Removes what two changes made together leave without meaning: objects whose
 * group was deleted meanwhile, and groups with nothing left inside.
 */
export function dropLooseItems(model: DesignModel): void {
  for (;;) {
    const groups = new Set(model.items.filter(item => item.kind === 'group').map(item => item.id));
    const filled = new Set(model.items.map(item => item.parent).filter(Boolean));
    const kept = model.items.filter((item: DesignItem) => (!item.parent || groups.has(item.parent)) && (item.kind !== 'group' || filled.has(item.id)));
    if (kept.length === model.items.length) return;
    model.items = kept;
  }
}

/** The model once a step is applied, or null when the result would not be a model (too many objects, a group inside itself). */
export function withStep(model: DesignModel, step: ModelPatch): DesignModel | null {
  const next = clone(model);
  applyModelPatch(next, { s: step.s, d: step.d, m: step.m });
  dropLooseItems(next);
  return modelProblem(next) ? null : next;
}

/** A guest's side: what the owner has, what was sent, and what is on screen. */
export class ModelGuest {
  /** The owner's model, as last received. */
  private confirmed: DesignModel;
  private inflight: ModelPatch | null = null;

  constructor(model: DesignModel) {
    this.confirmed = clone(model);
  }

  get waiting(): boolean {
    return this.inflight !== null;
  }

  /** What the owner will have once the step on its way is applied. */
  private sent(): DesignModel {
    return this.inflight ? withStep(this.confirmed, this.inflight) ?? clone(this.confirmed) : clone(this.confirmed);
  }

  /** Something on screen is not in the owner's model yet, as far as is known here. */
  pending(shown: DesignModel): boolean {
    return this.inflight !== null || !!unordered(diffModel(this.confirmed, shown));
  }

  /** The owner refused the step on its way: back to what they have. */
  refused(): DesignModel {
    this.inflight = null;
    return clone(this.confirmed);
  }

  /** After a lost connection: the owner's model as it is now, with what was done here meanwhile. */
  rejoin(model: DesignModel, shown: DesignModel): DesignModel {
    const mine = unordered(diffModel(this.confirmed, shown));
    this.inflight = null;
    this.confirmed = clone(model);
    return mine ? withStep(model, mine) ?? clone(model) : clone(model);
  }

  /** The next step to send for the model on screen, or null: nothing changed, or the last step is still on its way. */
  next(shown: DesignModel): ModelPatch | null {
    if (this.inflight) return null;
    const patch = unordered(diffModel(this.confirmed, shown));
    if (!patch) return null;
    this.inflight = clone(patch);
    return patch;
  }

  /**
   * Events received from the owner. `mine`: they are the result of the step on
   * its way. Returns the model to show, with what is not sent yet.
   */
  receive(events: DesignEvent[], mine: boolean, shown: DesignModel): DesignModel {
    const waiting = unordered(diffModel(this.sent(), shown));
    if (mine) this.inflight = null;
    for (const event of events) if (event.a === 'model') applyModelPatch(this.confirmed, event.p);
    const next = this.sent();
    return waiting ? withStep(next, waiting) ?? next : next;
  }
}
