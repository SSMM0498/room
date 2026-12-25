const UNITS = [['day', 86_400_000], ['hour', 3_600_000], ['minute', 60_000]] as const;

/** "5 minutes ago", "yesterday", then the date after a week. */
export function timeAgo(iso: string, locale: string, now = Date.now()): string {
  const age = now - new Date(iso).getTime();
  if (age > 7 * 86_400_000) return new Date(iso).toLocaleDateString(locale, { day: 'numeric', month: 'short' });
  const relative = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  for (const [unit, size] of UNITS) if (age >= size) return relative.format(-Math.floor(age / size), unit);
  return relative.format(0, 'second');
}
