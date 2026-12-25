/**
 * Checkpoints of a 3D course.
 *
 * As in the Arduino workshop, the author pins an instruction on the timeline;
 * playback stops there and the learner takes control, changes the model, then
 * asks for a check. Here the checks are about the part itself:
 *   - a shape is there, as a solid or as a hole;
 *   - a part was dug (a group holds a hole);
 *   - the printed part has given dimensions, or a volume in a range;
 *   - an electronic part fits: it is in the model, no matter touches it and the
 *     passages it needs are clear;
 * and optionally a multiple-choice question.
 *
 * Everything is computed in the browser with the geometry kernel, and in the
 * tests with the same one.
 */
import type { DesignItem, DesignItemKind, DesignModel } from '../../../types/design';
import type { CheckpointQuiz } from '../../arduino/course/checkpoints';
import { addOpening, clone, shapeOf, topLevel } from '../model';
import { templateOf } from '../templates';

export type DesignCheck =
  /** At least `min` objects of this kind, anywhere in the model. `hole`: only holes, or only solids. */
  | { kind: 'shape'; shape: Exclude<DesignItemKind, 'template'>; min: number; hole?: boolean }
  /** At least `min` holes dig a part (they are in a group with a solid). */
  | { kind: 'hole'; min: number }
  /** What would be printed measures this, in millimetres; null leaves a side free. */
  | { kind: 'size'; size: [number | null, number | null, number | null]; tolerance: number }
  /** What would be printed has a volume in this range, in cubic millimetres. */
  | { kind: 'volume'; min: number; max: number }
  /** The template `ref` is in the model, nothing printed touches it and its openings are clear. */
  | { kind: 'fits'; ref: string };

export type DesignCheckKind = DesignCheck['kind'];
export const DESIGN_CHECK_KINDS: DesignCheckKind[] = ['shape', 'hole', 'size', 'volume', 'fits'];

export interface DesignCheckpoint {
  id: string;
  /** Millisecond of the recording where playback stops. */
  t: number;
  title: string;
  instruction: string;
  checks: DesignCheck[];
  quiz?: CheckpointQuiz;
  /** Up to three hints, from the vaguest to the most precise. */
  hints: string[];
}

export interface DesignCheckOutcome {
  check: DesignCheck;
  ok: boolean;
  /** What is checked, or what is missing when it fails, in plain words. */
  message: string;
}

export interface DesignCheckpointResult {
  ok: boolean;
  outcomes: DesignCheckOutcome[];
  /** Set when the checkpoint has a question. */
  quiz?: { ok: boolean; explanation: string };
}

/** What the checks ask the geometry kernel (`DesignKernel` gives it). */
export interface CheckKernel {
  printable(model: DesignModel): { volume: number; box: { min: number[]; max: number[] } } | null;
  overlap(model: DesignModel, a: DesignItem, b: DesignItem): number;
}

type Locale = 'fr' | 'en';

/** Matter counts as touching from this volume on (mm³): two faces that only meet share none. */
const TOUCH_MM3 = 0.5;
const AXES = ['X', 'Y', 'Z'] as const;

const mm = (value: number) => String(Math.round(value * 10) / 10);
const cm3 = (value: number) => String(Math.round(value / 100) / 10);

function shapeName(kind: DesignItemKind, locale: Locale): string {
  if (kind === 'group') return locale === 'fr' ? 'groupe' : 'group';
  const shape = shapeOf(kind as never);
  return ((locale === 'fr' ? shape?.nameFr : shape?.nameEn) ?? kind).toLowerCase();
}

export function runDesignCheck(model: DesignModel, check: DesignCheck, kernel: CheckKernel, locale: Locale): DesignCheckOutcome {
  const fr = locale === 'fr';
  const done = (ok: boolean, yes: string, no: string): DesignCheckOutcome => ({ check, ok, message: ok ? yes : no });

  switch (check.kind) {
    case 'shape': {
      const min = Math.max(1, Math.round(check.min) || 1);
      const count = model.items.filter(item => item.kind === check.shape && (check.hole === undefined || !!item.hole === check.hole)).length;
      const name = shapeName(check.shape, locale);
      const what = check.hole === true ? (fr ? `${name} en trou` : `${name} as a hole`) : name;
      return done(count >= min,
        fr ? `Forme présente : ${what}` : `Shape present: ${what}`,
        min > 1
          ? (fr ? `Il faut ${min} × ${what} (vous en avez ${count})` : `${min} × ${what} needed (you have ${count})`)
          : (fr ? `Ajoutez : ${what}` : `Add: ${what}`));
    }
    case 'hole': {
      const min = Math.max(1, Math.round(check.min) || 1);
      const groups = new Set(model.items.filter(item => item.parent && !item.hole).map(item => item.parent));
      const count = model.items.filter(item => item.hole && item.parent && groups.has(item.parent)).length;
      return done(count >= min,
        fr ? 'La pièce est creusée' : 'The part is dug',
        count === 0
          ? (fr ? 'Creusez la pièce : groupez un trou avec un solide' : 'Dig the part: group a hole with a solid')
          : (fr ? `Il faut ${min} trous dans la pièce (elle en a ${count})` : `${min} holes needed in the part (it has ${count})`));
    }
    case 'size': {
      const part = kernel.printable(model);
      if (!part) return done(false, '', fr ? 'Il n’y a rien à imprimer : ajoutez un solide' : 'Nothing to print: add a solid');
      const tolerance = Math.max(0.05, check.tolerance || 0);
      const wrong: string[] = [];
      check.size.forEach((wanted, axis) => {
        if (wanted === null) return;
        const has = part.box.max[axis]! - part.box.min[axis]!;
        if (Math.abs(has - wanted) > tolerance + 1e-6) wrong.push(`${AXES[axis]} : ${mm(has)} mm ${fr ? 'au lieu de' : 'instead of'} ${mm(wanted)} mm`);
      });
      const wantedText = check.size.map(value => (value === null ? '…' : mm(value))).join(' × ');
      return done(wrong.length === 0,
        fr ? `La pièce mesure ${wantedText} mm` : `The part measures ${wantedText} mm`,
        fr ? `Dimensions à corriger — ${wrong.join(' ; ')}` : `Dimensions to fix — ${wrong.join('; ')}`);
    }
    case 'volume': {
      const part = kernel.printable(model);
      if (!part) return done(false, '', fr ? 'Il n’y a rien à imprimer : ajoutez un solide' : 'Nothing to print: add a solid');
      const range = `${cm3(check.min)} – ${cm3(check.max)} cm³`;
      return done(part.volume >= check.min && part.volume <= check.max,
        fr ? `Volume de matière correct (${cm3(part.volume)} cm³)` : `Right volume of matter (${cm3(part.volume)} cm³)`,
        part.volume < check.min
          ? (fr ? `Pas assez de matière : ${cm3(part.volume)} cm³, attendu ${range}` : `Not enough matter: ${cm3(part.volume)} cm³, expected ${range}`)
          : (fr ? `Trop de matière : ${cm3(part.volume)} cm³, attendu ${range}` : `Too much matter: ${cm3(part.volume)} cm³, expected ${range}`));
    }
    case 'fits': {
      const template = templateOf(check.ref);
      const name = (fr ? template?.nameFr : template?.nameEn) ?? check.ref;
      const placed = topLevel(model).filter(item => item.kind === 'template' && item.props?.ref === check.ref);
      if (!template || placed.length === 0) return done(false, '', fr ? `Posez le gabarit : ${name}` : `Place the template: ${name}`);
      const solids = topLevel(model).filter(item => !item.hole && item.kind !== 'template');
      if (solids.length === 0) return done(false, '', fr ? `Construisez la pièce autour de : ${name}` : `Build the part around: ${name}`);

      // One placed template that fits is enough: the others may be spares.
      let problem = '';
      for (const item of placed) {
        problem = '';
        if (solids.some(solid => kernel.overlap(model, solid, item) > TOUCH_MM3)) {
          problem = fr ? `La pièce traverse ${name} : laissez-lui sa place` : `The part goes through ${name}: leave it its room`;
          continue;
        }
        // Each opening, as a solid where the template stands, must meet no matter.
        const scratch = clone(model);
        for (const opening of template.openings) {
          const passage = addOpening(scratch, item, opening.shape);
          delete passage.hole;
          if (solids.some(solid => kernel.overlap(scratch, solid, passage) > TOUCH_MM3)) {
            const label = fr ? opening.nameFr : opening.nameEn;
            problem = fr ? `Ouverture bouchée : ${label} (${name})` : `Opening blocked: ${label} (${name})`;
            break;
          }
        }
        if (!problem) break;
      }
      return done(!problem, fr ? `${name} rentre, ses ouvertures sont dégagées` : `${name} fits, its openings are clear`, problem);
    }
  }
}

/** Runs every check of a checkpoint on the learner's model. `answer`: the choices picked for the question (one index, or several). */
export function verifyDesignCheckpoint(
  checkpoint: DesignCheckpoint,
  model: DesignModel,
  kernel: CheckKernel,
  locale: Locale,
  answer: number | number[] | null = null,
): DesignCheckpointResult {
  const outcomes = checkpoint.checks.map(check => runDesignCheck(model, check, kernel, locale));
  const picked = new Set(answer === null ? [] : Array.isArray(answer) ? answer : [answer]);
  const quiz = checkpoint.quiz
    ? { ok: checkpoint.quiz.choices.every((choice, index) => choice.correct === picked.has(index)), explanation: checkpoint.quiz.explanation }
    : undefined;
  return { ok: outcomes.every(outcome => outcome.ok) && (quiz?.ok ?? true), outcomes, ...(quiz ? { quiz } : {}) };
}

export function newDesignCheckpoint(t: number, title: string): DesignCheckpoint {
  return {
    id: `cp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    t: Math.round(t),
    title,
    instruction: '',
    checks: [],
    hints: [],
  };
}

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/** Whether a check read from a file has everything `runDesignCheck` reads. */
function checkOk(value: unknown): value is DesignCheck {
  const check = value as Partial<Record<string, unknown>> | null;
  if (!check || typeof check !== 'object') return false;
  switch (check.kind) {
    case 'shape':
      return typeof check.shape === 'string' && isNumber(check.min) && (check.hole === undefined || typeof check.hole === 'boolean');
    case 'hole':
      return isNumber(check.min);
    case 'size':
      return Array.isArray(check.size) && check.size.length === 3 && check.size.every(side => side === null || isNumber(side)) && isNumber(check.tolerance);
    case 'volume':
      return isNumber(check.min) && isNumber(check.max);
    case 'fits':
      return typeof check.ref === 'string';
    default:
      return false;
  }
}

function quizOk(value: unknown): value is CheckpointQuiz {
  const quiz = value as Partial<CheckpointQuiz> | null;
  return !!quiz && typeof quiz === 'object' && typeof quiz.question === 'string' && typeof quiz.explanation === 'string'
    && Array.isArray(quiz.choices) && quiz.choices.length > 0 && quiz.choices.length <= 10
    && quiz.choices.every(choice => !!choice && typeof choice.text === 'string' && typeof choice.correct === 'boolean');
}

/** Keeps the checkpoints that are well formed, in order. A recording made elsewhere is never trusted. */
export function sanitizeDesignCheckpoints(value: unknown, duration: number): DesignCheckpoint[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((cp): cp is DesignCheckpoint =>
      !!cp && typeof cp === 'object'
      && typeof cp.id === 'string' && typeof cp.t === 'number' && cp.t >= 0 && cp.t <= duration
      && typeof cp.title === 'string' && Array.isArray(cp.checks) && Array.isArray(cp.hints))
    .map((cp) => {
      const { quiz, ...rest } = cp;
      return {
        ...rest,
        instruction: typeof cp.instruction === 'string' ? cp.instruction : '',
        checks: cp.checks.filter(checkOk).slice(0, 20),
        ...(quizOk(quiz) ? { quiz } : {}),
        hints: cp.hints.filter((hint: unknown) => typeof hint === 'string').slice(0, 3),
      };
    })
    .sort((a, b) => a.t - b.t);
}
