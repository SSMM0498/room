import type { LiveCard } from '#shared/types/live';

/** The lives in progress, the most followed first. */
export default defineEventHandler((): LiveCard[] => openLives());
