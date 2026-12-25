import type { PublicUser, Workshop } from './school';

/** A live in progress, as listed in the catalog. */
export interface LiveCard {
  id: string;
  title: string;
  author: PublicUser;
  started: string;
  viewers: number;
  /** The workshop it takes place in. */
  workshop: Workshop;
}
