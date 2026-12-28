type FilterKey = 'q' | 'level' | 'theme' | 'board' | 'language' | 'access' | 'duration' | 'sort' | 'page' | 'shelf' | 'content' | 'workshop';

/**
 * The filters of the catalog live in the URL query, so that a filtered list can
 * be shared as a link and the back button works. Nothing is kept elsewhere.
 */
export const useCourseFilters = () => {
  const route = useRoute();
  const router = useRouter();

  const read = (key: FilterKey) => {
    const value = route.query[key];
    return typeof value === 'string' ? value : '';
  };

  const filters = computed(() => ({
    shelf: read('shelf') === 'community' ? 'community' as const : 'official' as const,
    /** The board mixes both shelves until one is chosen. */
    boardShelf: ['official', 'community'].includes(read('shelf')) ? read('shelf') : '',
    // Inside the Community shelf: its tutorials, or its montages.
    content: read('shelf') === 'community' && ['circuits', 'montages'].includes(read('content')) ? 'montages' as const : 'courses' as const,
    q: read('q'),
    workshop: ['arduino', 'design'].includes(read('workshop')) ? read('workshop') : '',
    level: read('level'),
    theme: read('theme'),
    board: read('board'),
    language: read('language'),
    access: read('access'),
    duration: read('duration'),
    sort: read('sort') || 'recent',
    page: Math.max(1, Number.parseInt(read('page'), 10) || 1),
  }));

  /** Changing any filter but the page goes back to the first page. */
  const setFilters = (patch: Partial<Record<FilterKey, string | number | null>>) => {
    const next = new Map<string, string>();
    for (const [key, value] of Object.entries(route.query)) {
      if (typeof value === 'string') next.set(key, value);
    }
    for (const [key, value] of Object.entries(patch)) {
      if (value === null || value === '' || value === undefined) next.delete(key);
      else next.set(key, String(value));
    }
    if (!('page' in patch)) next.delete('page');
    return router.replace({ query: Object.fromEntries(next) });
  };

  const resetFilters = () => {
    const kept = (['shelf', 'content'] as const).filter(key => read(key)).map(key => [key, read(key)]);
    return router.replace({ query: Object.fromEntries(kept) });
  };

  /** The filters set on the board, the search apart: it has its own field. */
  const BOARD_KEYS = ['shelf', 'workshop', 'level', 'theme', 'language', 'access', 'duration', 'sort'] as const;
  const activeCount = computed(() => BOARD_KEYS.filter(key => read(key)).length);
  const resetBoard = () => setFilters(Object.fromEntries(BOARD_KEYS.map(key => [key, null])));

  /** The search text: reading is the query, writing replaces it. */
  const search = computed({
    get: () => filters.value.q,
    set: (value: string) => { void setFilters({ q: value }); },
  });

  const hasFilters = computed(() => ['q', 'workshop', 'level', 'theme', 'board', 'language', 'access', 'duration'].some(k => read(k as FilterKey)));

  return { filters, setFilters, resetFilters, resetBoard, activeCount, search, hasFilters };
};
