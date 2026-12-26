import type { WorkshopInset } from '~/utils/workshop-ui';

const GAP = 16;
/** Under the header. */
const TOP = 76;
/** The dock, along the left side. */
const DOCK = 70;
/** What stands beside the dock begins here. */
const BESIDE = GAP + DOCK + 12;
/** The tools of the view, under the free part. */
const TOOLS = 46;
const CHAPTERS = 224;
/** A piece of the dock, with the space around it. */
const PIECE = 56;

/**
 * Where the panels of a workshop are, and what they leave of the workbench: the
 * workbench goes under them, and centres what it shows in the free part.
 */
export function useWorkshopLayout(page: {
  small: () => boolean;
  /** The list of chapters is beside the dock. */
  chapters: () => boolean;
  /** The tools of the view are there: not while a course is watched. */
  tools: () => boolean;
  /** Another panel (the live's) stands beside the two of the workshop. */
  aside: () => boolean;
}) {
  /** The panels put away: the two on the right, and the chapters. */
  const folded = reactive({ first: false, second: false, chapters: false });
  // A small screen has no button to unfold them.
  watch(page.small, (small) => { if (small) folded.first = folded.second = folded.chapters = false; });
  const zone = ref<HTMLElement | null>(null);
  const { width: zoneWidth, height: zoneHeight } = useElementSize(zone, undefined, { box: 'border-box' });

  const inset = computed<WorkshopInset>(() => {
    if (page.small()) return { top: 0, right: 0, bottom: 0, left: 0 };
    const away = folded.first && folded.second && !page.aside();
    return {
      top: TOP,
      right: away ? GAP : Math.round(zoneWidth.value) + 2 * GAP,
      bottom: page.tools() ? TOOLS + 2 * GAP : GAP,
      left: page.chapters() && !folded.chapters ? BESIDE + CHAPTERS + GAP : BESIDE,
    };
  });

  /** The tray opens beside the dock, clear of the chapters. */
  const tray = computed(() => ({ top: page.chapters() && folded.chapters ? TOP + 56 : TOP, left: inset.value.left }));

  /** How many pieces the dock can show above `fixed` pixels of buttons: the others are in the tray. */
  const piecesFor = (fixed: number) => Math.max(0, Math.floor((zoneHeight.value - fixed) / PIECE));

  return { folded, zone, inset, tray, piecesFor };
}
