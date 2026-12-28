/* eslint-disable @typescript-eslint/no-explicit-any -- records and untrusted JSON */
import type { ContentStatus, CourseKind, PreSortVerdict } from '#shared/types/school';
import { designLines, designTexts, partLines, workshopOf } from './recording-summary';

/**
 * The pre-sort of Community submissions, and the rules for moving a content
 * from one status to another.
 *
 * Phase 1 has no AI provider: `preSort` is a deterministic classifier. Its
 * signature (a plain input object, a verdict with stable reason codes) is what
 * an AI call will implement later; routes only depend on `runPreSort`, which is
 * the single place to swap.
 */

export interface PreSortInput {
  title: string;
  description: string;
  /** Milliseconds of the recording; 0 for a montage. */
  duration: number;
  chapterCount: number;
  /** Parts of the circuit (a montage's own, or the lines of a recording). */
  partCount: number;
  /** Events of the recording; 0 for a montage. */
  eventCount: number;
  /** Any other free text of the submission (chapter titles, code comments...). */
  texts: string[];
  /** Age of the author's account in milliseconds. */
  authorAgeMs: number;
  /** Its slides hold images no administrator has looked at. */
  pictures?: boolean;
  /** The others skip the checks that only make sense for a recording. */
  subject: 'recording' | 'montage' | 'path';
}

export interface PreSortResult {
  verdict: PreSortVerdict;
  /** Stable codes (see REASON_LABELS), never sentences: the page words them. */
  reasons: string[];
}

export const PRESORT_MIN_DURATION_MS = 20_000;
export const PRESORT_LONG_WITHOUT_CHAPTERS_MS = 10 * 60_000;
export const PRESORT_NEW_ACCOUNT_MS = 24 * 3600_000;

// Deliberately short: this catches the obvious, a human reviews the rest.
const BLOCKED_WORDS = [
  'fuck', 'shit', 'bitch', 'asshole', 'nigger', 'viagra', 'casino', 'porn',
  'connard', 'connasse', 'salope', 'putain', 'encule', 'enculé', 'nique ta', 'pute',
];

const wordPattern = (word: string) => new RegExp(`(^|[^\\p{L}])${word}([^\\p{L}]|$)`, 'iu');
const BLOCKED = BLOCKED_WORDS.map(wordPattern);
const LINK = /https?:\/\/|www\./i;

export function preSort(input: PreSortInput): PreSortResult {
  const text = [input.title, input.description, ...input.texts].join('\n');

  const refuse: string[] = [];
  if (input.subject === 'recording') {
    if (input.eventCount === 0 || input.duration <= 0) refuse.push('empty-recording');
    else if (input.duration < PRESORT_MIN_DURATION_MS) refuse.push('recording-too-short');
  }
  if (BLOCKED.some(re => re.test(text))) refuse.push('blocked-words');
  if (refuse.length) return { verdict: 'refuse', reasons: refuse };

  const review: string[] = [];
  if (LINK.test(text)) review.push('contains-links');
  if (input.pictures) review.push('slides-with-images');
  if (input.title.trim().length < 5) review.push('title-too-short');
  if (input.description.trim().length < 20) review.push('description-too-short');
  if (input.subject === 'recording'
    && input.chapterCount === 0 && input.duration > PRESORT_LONG_WITHOUT_CHAPTERS_MS) {
    review.push('no-chapters');
  }
  if (input.authorAgeMs < PRESORT_NEW_ACCOUNT_MS) review.push('new-account');
  if (review.length) return { verdict: 'review', reasons: review };

  return { verdict: 'publish', reasons: [] };
}

/** The one entry point of the routes; an AI provider would be called here. */
export async function runPreSort(input: PreSortInput): Promise<PreSortResult> {
  return preSort(input);
}

/** Reasons that ask for better work, not for caution. */
const QUALITY_REASONS = new Set(['title-too-short', 'description-too-short', 'no-chapters']);

/**
 * The pre-sort of a content already online, changed by its author. What the
 * version online was already short of does not count again: an administrator
 * accepted it, and each save would otherwise take the content down.
 */
export async function preSortChange(before: PreSortInput, after: PreSortInput): Promise<PreSortResult> {
  const result = await runPreSort(after);
  if (result.verdict !== 'review') return result;
  const known = preSort(before).reasons;
  const reasons = result.reasons.filter(reason => !(QUALITY_REASONS.has(reason) && known.includes(reason)));
  return reasons.length ? { verdict: 'review', reasons } : { verdict: 'publish', reasons: [] };
}

/** A voice replaced since the last publication is for an administrator to hear, whatever the rest is worth. */
export function unheardVoice(course: Record<string, any>, result: PreSortResult): PreSortResult {
  if (!course.voice_unheard || result.verdict === 'refuse') return result;
  return { verdict: 'review', reasons: [...result.reasons, 'voice-changed'] };
}

/** What the pre-sort looks at in a tutorial; an empty recording was given no duration at upload. */
export function tutorialInput(course: Record<string, any>, authorCreated: string): PreSortInput {
  const titles = (list: unknown) => (Array.isArray(list) ? list.map(item => String(item?.title ?? '')) : []);
  return {
    title: course.title,
    description: course.description ?? '',
    duration: course.duration ?? 0,
    chapterCount: titles(course.chapters).length,
    partCount: (course.parts ?? []).length,
    eventCount: course.duration > 0 ? 1 : 0,
    texts: [course.prerequisites ?? '', ...titles(course.chapters), ...titles(course.checkpoints), course.slides?.text ?? ''],
    pictures: (course.slides?.pictures ?? []).some((id: string) => !course.slides.seen?.includes(id)),
    authorAgeMs: accountAgeMs(authorCreated),
    subject: 'recording',
  };
}

export function montageInput(montage: Record<string, any>, authorCreated: string): PreSortInput {
  const design = workshopOf(montage) === 'design';
  return {
    title: montage.title,
    description: montage.description ?? '',
    duration: 0,
    chapterCount: 0,
    partCount: (design ? designLines(montage.circuit) : partLines(montage.circuit)).length,
    eventCount: 0,
    texts: design ? designTexts(montage.circuit) : [montage.circuit?.code?.text ?? ''],
    authorAgeMs: accountAgeMs(authorCreated),
    subject: 'montage',
  };
}

/** A path is its title and its description: its courses were looked at when they were published. */
export function pathInput(path: Record<string, any>, authorCreated: string): PreSortInput {
  return {
    title: path.title, description: path.description ?? '', duration: 0, chapterCount: 0, partCount: 0, eventCount: 0, texts: [],
    authorAgeMs: accountAgeMs(authorCreated), subject: 'path',
  };
}

/** Age of an account from its creation date (PocketBase format). */
export function accountAgeMs(created: string, now = Date.now()): number {
  const at = Date.parse(created.replace(' ', 'T'));
  return Number.isFinite(at) ? now - at : 0;
}

/**
 * Whether a status change is allowed.
 * An administrator may set any status. An author may only unpublish, archive,
 * or re-publish what was already published once (and was not removed), which
 * goes through the pre-sort again (changeStatus): a first publication always
 * takes the submit route.
 */
export function mayChangeStatus(args: {
  kind: CourseKind | 'montage';
  from: ContentStatus;
  to: ContentStatus;
  admin: boolean;
  everPublished: boolean;
}): boolean {
  const { kind, from, to, admin, everPublished } = args;
  if (admin) return from !== to;
  if (from === 'removed') return false; // only an administrator brings it back
  if (from === 'review') return to === 'draft'; // the author may withdraw a held submission
  if (to === 'removed' || to === 'review') return false;
  if (kind === 'course') return false; // the official catalog is edited by administrators
  if (to === 'public' || to === 'unlisted') return everPublished && from !== to;
  return (to === 'draft' || to === 'archived') && from !== to;
}
