import type { ContentStatus, CourseKind, PreSortVerdict } from '#shared/types/school';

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
  /** 'montage' skips the checks that only make sense for a recording. */
  subject: 'recording' | 'montage';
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

/** Age of an account from its creation date (PocketBase format). */
export function accountAgeMs(created: string, now = Date.now()): number {
  const at = Date.parse(created.replace(' ', 'T'));
  return Number.isFinite(at) ? now - at : 0;
}

/**
 * Whether a status change is allowed.
 * An administrator may set any status. An author may only unpublish, archive,
 * or re-publish what was already published once (and was not removed): a first
 * publication always goes through the submit route and its pre-sort.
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
