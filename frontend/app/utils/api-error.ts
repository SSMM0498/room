/**
 * Extracts the human-readable message out of an error returned by a server route.
 * Nitro puts the `statusMessage` given to `createError` in the response body.
 */
export const getApiErrorMessage = (error: unknown, fallback: string): string => {
  const data = (error as { data?: { statusMessage?: string; message?: string } } | null)?.data;
  return data?.statusMessage || data?.message || fallback;
};

/** The course to complete first, when the server refused one that is still locked in its path; null for any other error. */
export const lockedBy = (error: unknown): string | null => {
  const detail = (error as { data?: { data?: { code?: string; title?: string } } } | null)?.data?.data;
  return detail?.code === 'course_locked' ? detail.title ?? '' : null;
};

/** Why the server refused to change a content that is online (codes of `community.reasons`), or null for any other error. */
export const refusedReasons = (error: unknown): string[] | null => {
  const detail = (error as { data?: { data?: { code?: string; reasons?: string[] } } } | null)?.data?.data;
  return detail?.code === 'refused' ? detail.reasons ?? [] : null;
};
