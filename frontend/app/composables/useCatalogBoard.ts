/**
 * Which course (and its column) is open on the catalog board. Shared between the
 * cards (which open/close) and the columns (which widen to show the detail).
 */
export const useCatalogBoard = () => {
  const openCourseId = useState<string | null>('catalog-open-course', () => null);
  const openColumnId = useState<string | null>('catalog-open-column', () => null);

  function open(courseId: string, columnId?: string | null) {
    openCourseId.value = courseId;
    openColumnId.value = columnId ?? null;
    // Re-center the column once it has finished widening (the width transition is
    // 0.4s): centering earlier uses the old width, so it ends up off-centre.
    if (columnId && import.meta.client) {
      const recenter = () =>
        document.getElementById(columnId)?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
      nextTick(() => {
        recenter();              // start moving right away
        setTimeout(recenter, 450); // settle on the centre once fully expanded
      });
    }
  }

  function close() {
    openCourseId.value = null;
    openColumnId.value = null;
  }

  return { openCourseId, openColumnId, open, close };
};

/** The themes on the board, set by the catalog page and shown as tags by the header. */
export const useCatalogTags = () => useState<{ id: string; name: string }[]>('catalog-tags', () => []);

/** Whether the filters are out, under the header: its button opens them, the catalog page shows them. */
export const useCatalogFiltersOpen = () => useState('catalog-filters-open', () => false);
