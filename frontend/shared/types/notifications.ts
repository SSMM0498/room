import type { PublicUser } from './school';

/** What an account is told about. The texts are in i18n (notifications.type). */
export const NOTIFICATION_TYPES = [
  'comment', // someone commented on one of my courses
  'reply', // someone answered my comment
  'course', // an author I follow published something
  'live', // an author I follow is live
  'follow', // someone follows me
  'published', 'refused', 'removed', // the decision about my publication
  'order', // my order moved on
  'review', // administrators: a publication waits for a decision
  'new_order', // administrators: an order came in
  'error', // administrators: the server met an error it had not met before
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export interface NotificationView {
  id: string;
  type: NotificationType;
  /** Who did it, when it is someone. */
  actor: PublicUser | null;
  /** The course, the montage or the order it is about. */
  title: string;
  /** The status of an order. */
  detail: string;
  /** A page of the site, without the language. */
  link: string;
  read: boolean;
  created: string;
}

export interface NotificationList { items: NotificationView[]; unread: number }
