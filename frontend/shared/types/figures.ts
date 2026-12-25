/** The audience of the site and the errors met on it, as the administration shows them. */

export interface AudienceDay { day: string; views: number; visitors: number }
export interface AudienceRow { name: string; views: number; visitors: number }

export interface Audience {
  /** One line per day, the oldest first, the days without a visit included. */
  days: AudienceDay[];
  pages: AudienceRow[];
  /** The sites the visitors came from. */
  from: AudienceRow[];
}

/** `pages`: the pages rendered on Vercel, apart from the server of the API. */
export type SiteErrorSource = 'browser' | 'server' | 'pages';

export interface SiteErrorView {
  id: string;
  source: SiteErrorSource;
  message: string;
  stack: string;
  /** The last page or route where it happened. */
  place: string;
  browser: string;
  count: number;
  firstSeen: string;
  lastSeen: string;
  resolved: boolean;
}
