import type { PublicUser } from './school';

/** A live in progress, as listed in the catalog. */
export interface LiveCard {
  id: string;
  title: string;
  author: PublicUser;
  started: string;
  viewers: number;
}
