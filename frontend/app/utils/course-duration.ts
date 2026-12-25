import type { Theme } from '#shared/types/school';

/** "45 s", "12 min", "1 h 05": durations of the catalog are in milliseconds. */
export function formatDuration(ms: number): string {
  const seconds = Math.round(ms / 1000);
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}`;
}

/** A timestamp of the recording, "m:ss". */
export function formatTimestamp(ms: number): string {
  const total = Math.floor(ms / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** The name of a theme in the language of the page, falling back to English. */
export const themeName = (theme: Theme, locale: string): string =>
  locale === 'fr' && theme.name_fr ? theme.name_fr : theme.name;
