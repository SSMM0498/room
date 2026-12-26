import type { ArduinoMontage } from '~/types/arduino';
import { applyCircuitPatch, applyCodeEdit, clone, diffCircuit, diffText } from '../course/state';
import type { CircuitPatch, CodeEdit, CourseEvent } from '../course/types';

/**
 * Several people changing one montage at the same time.
 *
 * One browser owns the montage: its version is the true one. The others send it
 * what they change, one step at a time, and see their own change at once without
 * waiting. The owner places each step after what happened meanwhile, applies it,
 * and everybody (its author too) receives the result as ordinary course events.
 *
 * Circuit: a component or a wire changed twice keeps the last change. Program:
 * two edits are both kept, each moved by what the other added or removed.
 */

/** What a guest changed since their last step. */
export interface MontageStep {
  /** Number of program edits of the owner's the guest had seen. */
  rev: number;
  circuit?: CircuitPatch;
  code?: CodeEdit;
  /** The program edited as blocks, or converted back to text. */
  blocks?: { mode: 'text' | 'blocks'; blocks: unknown };
}

/**
 * The edit `a`, made without knowing about `b`, as it must be applied once `b`
 * is there. `stay`: when both insert at the same place, `a` comes first.
 */
export function moveEdit(a: CodeEdit, b: CodeEdit, stay = false): CodeEdit {
  const end = b.o + b.d;
  const shift = b.s.length - b.d;
  const place = (at: number, before: boolean): number => {
    if (at < b.o || (at === b.o && before)) return at;
    if (at >= end) return at + shift;
    // The text around this place was replaced.
    return before ? b.o : b.o + b.s.length;
  };
  if (a.d === 0) {
    const o = place(a.o, stay);
    return { o, d: 0, s: a.s };
  }
  const o = place(a.o, false);
  // The end stays before a text inserted right after what `a` removes.
  const to = Math.max(o, place(a.o + a.d, true));
  return { o, d: to - o, s: a.s };
}

/** Keeps an edit inside a text of this length: a broken message must not break the program. */
function fit(edit: CodeEdit, length: number): CodeEdit {
  const o = Math.min(Math.max(0, edit.o), length);
  return { o, d: Math.min(Math.max(0, edit.d), length - o), s: edit.s };
}

const modeOf = (montage: ArduinoMontage) => montage.code.mode ?? 'text';

function diffBlocks(before: ArduinoMontage, after: ArduinoMontage): MontageStep['blocks'] | null {
  const mode = modeOf(after);
  if (modeOf(before) === mode && (mode === 'text' || JSON.stringify(before.code.blocks ?? null) === JSON.stringify(after.code.blocks ?? null))) return null;
  return { mode, blocks: mode === 'blocks' ? clone(after.code.blocks ?? null) : null };
}

/** Without the order of the lists: a guest who did not know of a component must not remove it by omission. */
function unordered(patch: CircuitPatch | null): CircuitPatch | null {
  if (!patch) return null;
  const { po: _po, wo: _wo, ...rest } = patch;
  return Object.keys(rest).length > 0 ? rest : null;
}

function applyBlocks(montage: ArduinoMontage, blocks: NonNullable<MontageStep['blocks']>): void {
  montage.code.mode = blocks.mode;
  if (blocks.mode === 'blocks') montage.code.blocks = clone(blocks.blocks);
  else delete montage.code.blocks;
}

/** Applies a step to a montage, in place, in the order the recorder reads it. */
export function applyStep(montage: ArduinoMontage, step: MontageStep): void {
  if (step.circuit) applyCircuitPatch(montage, step.circuit);
  if (step.code) montage.code.text = applyCodeEdit(montage.code.text, fit(step.code, montage.code.text.length));
  if (step.blocks) applyBlocks(montage, step.blocks);
}

/** Removes the wires whose component is gone: one person drew it while another deleted the component. */
export function dropLooseWires(montage: ArduinoMontage): void {
  const parts = new Set(montage.parts.map(part => part.id));
  const kept = montage.wires.filter(wire => parts.has(wire.from.split(':')[0]!) && parts.has(wire.to.split(':')[0]!));
  if (kept.length !== montage.wires.length) montage.wires = kept;
}

/** The owner's side: remembers the edits of the program, to place the late ones. */
export class MontageOwner {
  private readonly edits: CodeEdit[] = [];

  /** To call with every event of the owner's recording. */
  saw(event: CourseEvent): void {
    if (event.a === 'code') this.edits.push(event.p);
  }

  /** The step as it must be applied now. */
  place(step: MontageStep): MontageStep {
    if (!step.code) return step;
    const from = Math.min(Math.max(0, step.rev), this.edits.length);
    let code = step.code;
    for (let i = from; i < this.edits.length; i++) code = moveEdit(code, this.edits[i]!);
    return { ...step, code };
  }
}

/** A guest's side: what the owner has, what was sent, and what is on screen. */
export class MontageGuest {
  /** The owner's montage, as last received. */
  private confirmed: ArduinoMontage;
  private rev: number;
  private inflight: MontageStep | null = null;

  constructor(montage: ArduinoMontage, rev: number) {
    this.confirmed = clone(montage);
    this.rev = rev;
  }

  get waiting(): boolean {
    return this.inflight !== null;
  }

  /** What the owner will have once the step on its way is applied. */
  private sent(): ArduinoMontage {
    const montage = clone(this.confirmed);
    if (this.inflight) applyStep(montage, this.inflight);
    return montage;
  }

  /** Something on screen is not in the owner's montage yet, as far as is known here. */
  pending(shown: ArduinoMontage): boolean {
    const { confirmed } = this;
    return this.inflight !== null || !!unordered(diffCircuit(confirmed, shown)) || confirmed.code.text !== shown.code.text || !!diffBlocks(confirmed, shown);
  }

  /** The owner refused the step on its way: back to what they have. */
  refused(): ArduinoMontage {
    this.inflight = null;
    return clone(this.confirmed);
  }

  /**
   * After a lost connection: the owner's montage as it is now. What was done
   * here meanwhile is placed on it, and leaves with the next step.
   */
  rejoin(montage: ArduinoMontage, rev: number, shown: ArduinoMontage): ArduinoMontage {
    const code = diffText(this.confirmed.code.text, montage.code.text);
    const circuit = diffCircuit(this.confirmed, montage);
    const blocks = diffBlocks(this.confirmed, montage);
    const sent = this.inflight?.code;
    // The step on its way had arrived, and only its answer was lost: its text must not be written twice.
    const landed = !!sent && !!code && sent.o === code.o && sent.d === code.d && sent.s === code.s;
    if (!landed) this.inflight = null;
    const events: CourseEvent[] = [
      ...(circuit ? [{ t: 0, a: 'circuit' as const, p: circuit }] : []),
      ...(code ? [{ t: 0, a: 'code' as const, p: code }] : []),
      ...(blocks ? [{ t: 0, a: 'blocks' as const, p: blocks }] : []),
    ];
    const next = this.receive(events, landed, shown);
    this.confirmed = clone(montage);
    this.rev = rev;
    return next;
  }

  /** The next step to send for the montage on screen, or null: nothing changed, or the last step is still on its way. */
  next(shown: ArduinoMontage): MontageStep | null {
    if (this.inflight) return null;
    const circuit = unordered(diffCircuit(this.confirmed, shown));
    const code = diffText(this.confirmed.code.text, shown.code.text);
    const blocks = diffBlocks(this.confirmed, shown);
    if (!circuit && !code && !blocks) return null;
    this.inflight = {
      rev: this.rev,
      ...(circuit ? { circuit } : {}),
      ...(code ? { code } : {}),
      ...(blocks ? { blocks } : {}),
    };
    return clone(this.inflight);
  }

  /**
   * Events received from the owner. `mine`: they are the result of the step on
   * its way. Returns the montage to show, with what is not sent yet.
   */
  receive(events: CourseEvent[], mine: boolean, shown: ArduinoMontage): ArduinoMontage {
    const sent = this.sent();
    const circuit = unordered(diffCircuit(sent, shown));
    let code = diffText(sent.code.text, shown.code.text);
    const blocks = diffBlocks(sent, shown);
    if (mine) this.inflight = null;

    for (const event of events) {
      if (event.a === 'circuit') {
        applyCircuitPatch(this.confirmed, event.p);
      } else if (event.a === 'blocks') {
        applyBlocks(this.confirmed, event.p);
      } else if (event.a === 'code') {
        this.confirmed.code.text = applyCodeEdit(this.confirmed.code.text, event.p);
        this.rev++;
        if (mine) continue;
        let after = event.p;
        if (this.inflight?.code) {
          after = moveEdit(event.p, this.inflight.code, true);
          this.inflight.code = moveEdit(this.inflight.code, event.p);
        }
        if (code) code = moveEdit(code, after);
      }
    }

    const next = this.sent();
    applyStep(next, { rev: 0, ...(circuit ? { circuit } : {}), ...(code ? { code } : {}), ...(blocks ? { blocks } : {}) });
    return next;
  }
}
