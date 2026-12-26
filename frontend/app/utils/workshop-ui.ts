/**
 * The look common to both workshops (/arduino and /design): bars and panels float
 * over the workbench. Under 1024 px, where courses are only watched, they are
 * flat and fill the screen.
 */

/** A group of buttons of the header. */
export const WORKSHOP_BAR
  = 'flex items-center gap-1 lg:pointer-events-auto lg:h-11 lg:px-1.5 lg:rounded-pill lg:border lg:border-default lg:bg-default lg:shadow-card';

/** A panel: its radius is the one of a 32 px pill plus the 8 px around it, so that both curves follow. */
export const WORKSHOP_ISLAND
  = 'bg-default overflow-hidden lg:rounded-card lg:border lg:border-default lg:shadow-card';

/** The bar of a course or of a live, under the workbench. */
export const WORKSHOP_FOOT = 'max-lg:border-t lg:mx-4 lg:mb-4 lg:rounded-card lg:border lg:shadow-card bg-default';

/** The part of the workbench that the panels leave free, as distances from its sides. */
export interface WorkshopInset { top: number; right: number; bottom: number; left: number }

/** The tools of the view, in a row under the free part. */
export const WORKSHOP_TOOLS
  = 'max-w-full overflow-x-auto [scrollbar-width:none] flex items-center gap-0.5 p-1.5 rounded-[22px] border border-default bg-default shadow-card pointer-events-auto';
