/**
 * The DOM id of a catalog board column, shared by the board (which sets it) and
 * the header tags (which scroll to it). Keyed by theme slug, with two fixed ids
 * for the Featured and Latest columns.
 */
export const catalogColumnId = (slug: string): string => `cat-col-${slug}`;
export const CATALOG_FEATURED_ID = 'cat-col-featured';
export const CATALOG_LATEST_ID = 'cat-col-latest';
