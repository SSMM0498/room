import type { PublicUser, Workshop } from './school';

/** A live in progress, or one announced for later, as listed in the catalog. */
export interface LiveCard {
  id: string;
  title: string;
  author: PublicUser;
  /** When it began; null while it is only announced. */
  started: string | null;
  /** When an announced live is to begin; null once it is on. */
  starts: string | null;
  viewers: number;
  /** By an author the caller follows. */
  followed?: boolean;
  /** The workshop it takes place in. */
  workshop: Workshop;
}
