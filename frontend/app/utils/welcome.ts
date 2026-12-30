import type { PathCard } from '#shared/types/school';

/** The guide shown once to a new account (`/welcome`): its three doors, and the questions behind the first one. */
export const WELCOME_DOORS = ['learn', 'build', 'teach'] as const;
export type WelcomeDoor = (typeof WELCOME_DOORS)[number];

export const WELCOME_SUBJECTS = ['arduino', 'electricity', 'components', 'code', 'computer', 'unsure'] as const;
export type WelcomeSubject = (typeof WELCOME_SUBJECTS)[number];

export const WELCOME_LEVELS = ['never', 'some', 'ease'] as const;
export type WelcomeLevel = (typeof WELCOME_LEVELS)[number];

/** The official paths, by their address in the catalog. */
const SUBJECT_PATHS: Record<Exclude<WelcomeSubject, 'unsure'>, string> = {
  arduino: 'premiers-pas-avec-arduino',
  electricity: 'comprendre-l-electricite',
  components: 'les-composants-electroniques',
  code: 'programmer-avec-methode',
  computer: 'dans-la-tete-d-un-ordinateur',
};

type Route = [first: keyof typeof SUBJECT_PATHS, then: keyof typeof SUBJECT_PATHS];

/** The path to begin with, then the one to follow it: what someone asks for may take the basics first. */
const ROUTES: Record<WelcomeSubject, Record<WelcomeLevel, Route>> = {
  arduino: { never: ['arduino', 'components'], some: ['arduino', 'components'], ease: ['code', 'computer'] },
  electricity: { never: ['electricity', 'components'], some: ['electricity', 'components'], ease: ['components', 'arduino'] },
  components: { never: ['electricity', 'components'], some: ['components', 'arduino'], ease: ['components', 'arduino'] },
  code: { never: ['arduino', 'code'], some: ['code', 'computer'], ease: ['code', 'computer'] },
  computer: { never: ['computer', 'arduino'], some: ['computer', 'code'], ease: ['computer', 'code'] },
  unsure: { never: ['arduino', 'electricity'], some: ['components', 'code'], ease: ['code', 'computer'] },
};

/** Why a path is advised: it is the one asked for, it prepares for it, it goes further, or it is a good start. */
export type WelcomeReason = 'match' | 'before' | 'further' | 'start';

export interface WelcomeAdvice {
  path: PathCard;
  then: PathCard | null;
  reason: WelcomeReason;
}

/** The paths to advise among those that are online, or null when there is none. */
export function advisePath(paths: PathCard[], subject: WelcomeSubject, level: WelcomeLevel): WelcomeAdvice | null {
  const official = paths.filter(path => path.kind === 'course');
  const find = (key: keyof typeof SUBJECT_PATHS) => official.find(path => path.slug === SUBJECT_PATHS[key]);
  const [first, then] = ROUTES[subject][level];
  const path = find(first);
  const next = find(then) ?? null;
  // Not online (or renamed): the next one, or the first of the catalog, without pretending it answers.
  if (!path) {
    if (next) return { path: next, then: null, reason: then === subject ? 'match' : 'start' };
    return official[0] ? { path: official[0], then: null, reason: 'start' } : null;
  }
  const reason = subject === 'unsure' ? 'start' : first === subject ? 'match' : then === subject ? 'before' : 'further';
  return { path, then: next, reason };
}
