/**
 * Shapes exchanged between the pages and the server routes of the school.
 *
 * The server never sends a raw PocketBase record: it maps each record to one of
 * these, so that private fields (e-mail, moderation notes of others, ...) never
 * leave it. See server/utils/school.ts for the mappers.
 */

import type { LiveCard } from './live';

export type Role = 'learner' | 'admin';
export type Language = 'en' | 'fr';
export type Level = 'beginner' | 'intermediate' | 'advanced';
export type Access = 'free' | 'premium';
/** course: the official catalog (rOOm courses). tutorial: the Community. */
export type CourseKind = 'course' | 'tutorial';
/** The format of a course: recorded in the workshop, or the replay of a live. */
export type CourseType = 'single' | 'live';
/** Where a montage is built and a course is given: the Arduino workshop, or the 3D one. */
export type Workshop = 'arduino' | 'design';
export type ContentStatus = 'draft' | 'review' | 'public' | 'unlisted' | 'archived' | 'removed';
export type ReportTarget = 'course' | 'montage' | 'path' | 'comment' | 'user' | 'live';

export const LEVELS: Level[] = ['beginner', 'intermediate', 'advanced'];
export const LANGUAGES: Language[] = ['en', 'fr'];
export const CONTENT_STATUSES: ContentStatus[] = ['draft', 'review', 'public', 'unlisted', 'archived', 'removed'];

/** Publications a Community author may submit per rolling 24 hours. */
export const COMMUNITY_DAILY_LIMIT = 3;
/** Share of the duration that completes a course without checkpoints. */
export const COMPLETION_SHARE = 0.95;
/** Largest files accepted for a course. A minute weighs about 1 MB, nearly all of it the voice. */
export const MAX_UPLOAD_BYTES = { recording: 32 * 1024 * 1024, audio: 200 * 1024 * 1024 };
/** What the courses of one account may take on the server; administrators have no limit. */
export const MAX_ACCOUNT_BYTES = 1024 * 1024 * 1024;
/** Size of one piece of a chunked upload. */
export const UPLOAD_CHUNK_BYTES = 4 * 1024 * 1024;

/** What anyone may see of an account. */
/** The avatar of an account: a face made of the "OO" and "_" of the logo (components/ds/Avatar.vue). */
export const FACE_EYES = ['open', 'happy', 'wink', 'odd', 'calm', 'wince'] as const;
export const FACE_MOUTHS = ['flat', 'smile', 'round', 'cat'] as const;
export type FaceEyes = (typeof FACE_EYES)[number];
export type FaceMouth = (typeof FACE_MOUTHS)[number];
export interface Face { color: CourseColor; eyes: FaceEyes; mouth: FaceMouth }

export interface PublicUser {
  id: string;
  username: string;
  name: string;
  face: Face;
  bio: string;
}

/** The signed-in account, as the account itself sees it. */
export interface SessionUser extends PublicUser {
  email: string;
  verified: boolean;
  role: Role;
  /** Null until the account chooses one: the interface then keeps its own. */
  language: Language | null;
  created: string;
}

export interface Theme {
  id: string;
  slug: string;
  name: string;
  name_fr: string;
}

export interface PartLine {
  /** Part type of the workshop (app/types/arduino.ts), e.g. "led". */
  type: string;
  label: string;
  count: number;
}

export interface ChapterSummary {
  title: string;
  /** Millisecond of the recording. */
  at: number;
}

export interface CheckpointSummary {
  id: string;
  title: string;
  at: number;
}

/** A course or a tutorial, as listed in the catalog. */
/** The colours of a course card (utils/course-duration.ts); the same names as in the `courses` collection. */
export const COURSE_COLORS = ['peach', 'yellow', 'lime', 'mint', 'teal', 'sky', 'violet', 'pink', 'rose', 'slate'] as const;
export type CourseColor = (typeof COURSE_COLORS)[number];

export interface CourseCard {
  id: string;
  slug: string;
  title: string;
  description: string;
  kind: CourseKind;
  /** Format: recorded course, or replay of a live. */
  type: CourseType;
  /** The workshop that plays it. */
  workshop: Workshop;
  access: Access;
  status: ContentStatus;
  level: Level | null;
  language: Language | null;
  board: 'uno';
  themes: Theme[];
  /** Milliseconds. */
  duration: number;
  author: PublicUser;
  /** Chosen by the author; null: the colour of the first theme. */
  color: CourseColor | null;
  featured: boolean;
  published_at: string | null;
  created: string;
  stats: { learners: number; completed: number; useful: number; notUseful: number };
}

/** The course page. */
export interface CourseDetail extends CourseCard {
  prerequisites: string;
  parts: PartLine[];
  chapters: ChapterSummary[];
  checkpoints: CheckpointSummary[];
  /** URLs of the files, through /api/courses/:id/recording and /audio. */
  recording: string | null;
  audio: string | null;
  /** Set for the author and the administrators only. */
  moderation_note?: string;
  /** For a premium course read by someone without the right: playback stops here (ms). */
  previewUntil: number | null;
  canEdit: boolean;
  /** The path the course is kept for, when it is not in the catalog. */
  path: { slug: string; title: string } | null;
  /** In a path followed step by step: the course to complete before this one opens. */
  locked: { slug: string; title: string } | null;
  /** Whether the signed-in account follows the author. */
  isFollowing: boolean;
  progress: CourseProgress | null;
  myReview: boolean | null;
}

export interface CourseProgress {
  position: number;
  furthest: number;
  passed: string[];
  skipped: string[];
  completed: boolean;
  completed_at: string | null;
}

export interface PathCard {
  id: string;
  slug: string;
  title: string;
  description: string;
  /** Official (course) or from the Community (tutorial). */
  kind: CourseKind;
  access: Access;
  status: ContentStatus;
  level: Level | null;
  themes: Theme[];
  featured: boolean;
  /** Final project included. */
  courseCount: number;
  author: PublicUser | null;
  /** Step by step: a course opens once the one before is completed. */
  inOrder: boolean;
  published_at: string | null;
  created: string;
}

/** A path must have this many courses that its readers can see before it is published. */
export const MIN_PATH_COURSES = 2;
export const MAX_PATH_COURSES = 50;

/** A course, in the page where a path is made. */
export interface PathMember extends CourseLink {
  slug: string;
  status: ContentStatus;
  /** Milliseconds. */
  duration: number;
  /** Username. */
  author: string;
  mine: boolean;
}

/** A path as its author or an administrator edits it. */
export interface PathEdit extends PathCard {
  courseIds: string[];
  finalProjectId: string | null;
  /** The courses shown in this path only. */
  exclusiveIds: string[];
  /** Its courses, final project included, in no particular order. */
  members: PathMember[];
  order: number;
  moderation_note: string;
}

/** A path the learner has begun. */
export interface FollowedPath extends PathCard {
  /** Courses completed, of `total` that can be watched. */
  done: number;
  total: number;
}

/** A course to go on with: one that was started, or the next one of a path. */
export interface ResumeItem extends CourseCard, PathMark {
  /** null: not started yet. */
  progress: CourseProgress | null;
  /** The path it belongs to, among those the learner is in. */
  path: { slug: string; title: string } | null;
}

/** The page "My learning". */
export interface Learning {
  /** What to go on with, the last one first. */
  resume: ResumeItem[];
  completed: CourseCard[];
  paths: FollowedPath[];
}

/** A course to open in its workshop. */
export interface CourseLink {
  id: string;
  title: string;
  workshop: Workshop;
}

/** The course that follows in a path. */
export interface NextCourse extends CourseLink {
  /** It opens only once the current course is completed. */
  waits: boolean;
}

/** A course suggested at the end of another one. */
export interface CourseSuggestion extends CourseLink {
  /** Milliseconds. */
  duration: number;
}

/** Where the learner is in a course of a path. */
export interface PathMark {
  completed: boolean;
  /** They got to the end of the course. */
  watched: boolean;
  /** Exercises still to pass before the course is completed. */
  exercisesLeft: number;
}

export interface PathStepCard extends CourseCard, PathMark {
  /** Locked: the title of the course to complete first. */
  lockedBy: string | null;
}

export interface PathDetail extends PathCard {
  courses: PathStepCard[];
  finalProject: PathStepCard | null;
  /** Courses completed by the learner, final project included. */
  completedCount: number;
  canEdit: boolean;
}

export interface MontageCard {
  id: string;
  title: string;
  description: string;
  status: ContentStatus;
  owner: PublicUser;
  originalAuthor: PublicUser | null;
  copiedFrom: string | null;
  themes: Theme[];
  featured: boolean;
  /** Components of a circuit, or objects of a 3D model. */
  partCount: number;
  workshop: Workshop;
  published_at: string | null;
  created: string;
  updated: string;
}

/** Page size of the public montages. */
export const MONTAGES_PER_PAGE = 24;

export interface MontageDetail extends MontageCard {
  /** The document of its workshop: an ArduinoMontage, or a DesignModel. */
  circuit: unknown;
  canEdit: boolean;
  moderation_note?: string;
}

export interface AttemptSummary {
  id: string;
  course: string;
  at: number;
  created: string;
  updated: string;
}

export interface CommentView {
  id: string;
  author: PublicUser;
  content: string;
  replyTo: string | null;
  removed: boolean;
  created: string;
  updated: string;
  replies?: CommentView[];
}

export interface Page<T> {
  items: T[];
  page: number;
  perPage: number;
  totalItems: number;
  totalPages: number;
}

/** Result of the automatic pre-sort of a Community submission. */
export type PreSortVerdict = 'publish' | 'review' | 'refuse';

// --- Authoring, montages and administration (appended) ----------------------------

/** A course or tutorial as its author or an administrator edits it. */
export interface CourseEdit extends CourseCard {
  prerequisites: string;
  parts: PartLine[];
  chapters: ChapterSummary[];
  checkpoints: CheckpointSummary[];
  moderation_note: string;
  hasRecording: boolean;
  hasAudio: boolean;
  themeIds: string[];
}

export interface PreSortResponse {
  verdict: PreSortVerdict;
  reasons: string[];
}

/** What the author dashboard lists. */
export interface AuthorContents {
  courses: CourseCard[];
  montages: MontageCard[];
  paths: PathCard[];
  /** The live in progress, then those announced. */
  lives: LiveCard[];
}

export interface AdminUserRow extends SessionUser {
  suspended: boolean;
}

export interface AdminReportRow {
  id: string;
  reporter: PublicUser | null;
  target_type: ReportTarget;
  target_id: string;
  /** Title or excerpt of what is reported, empty when it no longer exists. */
  target_title: string;
  reason: string;
  status: 'open' | 'resolved' | 'dismissed';
  created: string;
}

export interface AdminQueueItem {
  type: 'course' | 'montage' | 'path';
  id: string;
  /** Address of a course or a path, to open it; empty for a montage. */
  slug: string;
  title: string;
  kind: CourseKind | 'montage' | 'path';
  author: PublicUser;
  moderation_note: string;
  created: string;
}

export interface AdminMetrics {
  signups: { total: number; last7: number; last30: number };
  activeLearners: { last7: number; last30: number };
  coursesStarted: number;
  coursesCompleted: number;
  contentByStatus: Record<ContentStatus, number>;
}

export interface AuditEntry {
  id: string;
  actor: PublicUser;
  action: string;
  target_type: string;
  target_id: string;
  details: unknown;
  created: string;
}
