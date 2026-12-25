type FilterKey = 'q' | 'level' | 'theme' | 'board' | 'language' | 'access' | 'duration' | 'sort' | 'page' | 'shelf';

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
    q: read('q'),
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
    const shelf = read('shelf');
    return router.replace({ query: shelf ? { shelf } : {} });
  };

  /** The search text: reading is the query, writing replaces it. */
  const search = computed({
    get: () => filters.value.q,
    set: (value: string) => { void setFilters({ q: value }); },
  });

  const hasFilters = computed(() => ['q', 'level', 'theme', 'board', 'language', 'access', 'duration'].some(k => read(k as FilterKey)));

  return { filters, setFilters, resetFilters, search, hasFilters };
};
