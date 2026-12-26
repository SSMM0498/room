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

/** The panels on the right, from the top. */
type Side = 'first' | 'second';

/**
 * Where the panels of a workshop are, and what they leave of the workbench: the
 * workbench goes under them, and centres what it shows in the free part.
 */
export function useWorkshopLayout(page: {
  small: () => boolean;
  /** The list of chapters is beside the dock. */
  chapters: () => boolean;
  /** Another panel (the live's) stands beside the two of the workshop. */
  aside: () => boolean;
  /** A course is watched: its panels are as the instructor has them. */
  watching: () => boolean;
  /** The two panels on the right put away, as a course records them. */
  folds: Record<Side, Ref<boolean>>;
  /** The one the instructor points at, while a course is watched. */
  pointed: (side: Side) => boolean;
}) {
  /** What the viewer of a course folded or unfolded themself: until the instructor touches that panel. */
  const own = reactive<Record<Side, boolean | null>>({ first: null, second: null });
  for (const side of ['first', 'second'] as const) {
    watch([page.folds[side], () => page.pointed(side), page.watching], () => { own[side] = null; }, { flush: 'sync' });
  }
  const panel = (side: Side) => computed<boolean>({
    // A small screen has no button to unfold them.
    get: () => !page.small() && ((page.watching() ? own[side] : null) ?? page.folds[side].value),
    set: (away) => {
      if (page.watching()) own[side] = away;
      else page.folds[side].value = away;
    },
  });
  const chaptersAway = ref(false);
  /** The panels put away: the two on the right, and the chapters. */
  const folded = reactive({
    first: panel('first'),
    second: panel('second'),
    chapters: computed<boolean>({ get: () => !page.small() && chaptersAway.value, set: (away) => { chaptersAway.value = away; } }),
  });
  const zone = ref<HTMLElement | null>(null);
  const { width: zoneWidth, height: zoneHeight } = useElementSize(zone, undefined, { box: 'border-box' });

  const inset = computed<WorkshopInset>(() => {
    if (page.small()) return { top: 0, right: 0, bottom: 0, left: 0 };
    const away = folded.first && folded.second && !page.aside();
    return {
      top: TOP,
      right: away ? GAP : Math.round(zoneWidth.value) + 2 * GAP,
      bottom: TOOLS + 2 * GAP,
      left: page.chapters() && !folded.chapters ? BESIDE + CHAPTERS + GAP : BESIDE,
    };
  });

  /** The tray opens beside the dock, clear of the chapters. */
  const tray = computed(() => ({ top: page.chapters() && folded.chapters ? TOP + 56 : TOP, left: inset.value.left }));

  /** How many pieces the dock can show above `fixed` pixels of buttons: the others are in the tray. */
  const piecesFor = (fixed: number) => Math.max(0, Math.floor((zoneHeight.value - fixed) / PIECE));

  return { folded, zone, inset, tray, piecesFor };
}
