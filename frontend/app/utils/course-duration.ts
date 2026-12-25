import type { CourseCard, CourseColor, Theme } from '#shared/types/school';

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

/* ──────────────────────────────────────────────────────────────────────────
 * Design-system theme palettes
 * Maps a course theme to one of the pastel palettes declared in main.css
 * (see /design-system). Returns CSS-var values so callers bind them with
 * :style and Tailwind never needs to purge dynamic classes.
 * ────────────────────────────────────────────────────────────────────────── */
export interface ThemeStyle { key: string; bg: string; ink: string; icon: string }

const THEME_STYLES: Record<string, ThemeStyle> = {
  leds: { key: 'leds', bg: 'var(--color-theme-leds)', ink: 'var(--color-theme-leds-ink)', icon: 'i-ri-lightbulb-line' },
  sensors: { key: 'sensors', bg: 'var(--color-theme-sensors)', ink: 'var(--color-theme-sensors-ink)', icon: 'i-ri-temp-hot-line' },
  motors: { key: 'motors', bg: 'var(--color-theme-motors)', ink: 'var(--color-theme-motors-ink)', icon: 'i-ri-settings-3-line' },
  displays: { key: 'displays', bg: 'var(--color-theme-displays)', ink: 'var(--color-theme-displays-ink)', icon: 'i-ri-tv-2-line' },
  robotics: { key: 'robotics', bg: 'var(--color-theme-robotics)', ink: 'var(--color-theme-robotics-ink)', icon: 'i-ri-cpu-line' },
  sound: { key: 'sound', bg: 'var(--color-theme-sound)', ink: 'var(--color-theme-sound-ink)', icon: 'i-ri-volume-up-line' },
};
export const THEME_STYLE_LIST = Object.values(THEME_STYLES);

function matchThemeKey(s: string): string | null {
  const t = s.toLowerCase();
  // Screens first: "OLED" also contains "led".
  if (/lcd|screen|segment|oled/.test(t)) return 'displays';
  if (/led|light|blink|pwm|fade/.test(t)) return 'leds';
  if (/sensor|temp|ultrason|distance|measure/.test(t)) return 'sensors';
  if (/motor|servo|drive|wheel|dc\b/.test(t)) return 'motors';
  if (/display/.test(t)) return 'displays';
  if (/robot|car|rover|avoid/.test(t)) return 'robotics';
  if (/sound|buzz|audio|tone|melod/.test(t)) return 'sound';
  return null;
}

/** A stable pastel palette for a course/theme, keyed by its slug or name; the
 *  same seed always resolves to the same colour (deterministic fallback). */
export function themeStyle(seed: string | { slug?: string; name?: string } | null | undefined): ThemeStyle {
  const s = typeof seed === 'string' ? seed : (seed?.slug || seed?.name || '');
  const matched = matchThemeKey(s);
  if (matched) return THEME_STYLES[matched]!;
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return THEME_STYLE_LIST[h % THEME_STYLE_LIST.length]!;
}

/** The colours an author may give to a course card: those of the themes, and four more.
 *  Written in full: Tailwind only keeps the variables it finds in the sources. */
export const COURSE_COLOR_STYLES: Record<CourseColor, Pick<ThemeStyle, 'bg' | 'ink'>> = {
  peach: { bg: 'var(--color-theme-leds)', ink: 'var(--color-theme-leds-ink)' },
  yellow: { bg: 'var(--color-theme-sound)', ink: 'var(--color-theme-sound-ink)' },
  lime: { bg: 'var(--color-theme-lime)', ink: 'var(--color-theme-lime-ink)' },
  mint: { bg: 'var(--color-theme-sensors)', ink: 'var(--color-theme-sensors-ink)' },
  teal: { bg: 'var(--color-theme-teal)', ink: 'var(--color-theme-teal-ink)' },
  sky: { bg: 'var(--color-theme-motors)', ink: 'var(--color-theme-motors-ink)' },
  violet: { bg: 'var(--color-theme-robotics)', ink: 'var(--color-theme-robotics-ink)' },
  pink: { bg: 'var(--color-theme-pink)', ink: 'var(--color-theme-pink-ink)' },
  rose: { bg: 'var(--color-theme-rose)', ink: 'var(--color-theme-rose-ink)' },
  slate: { bg: 'var(--color-theme-displays)', ink: 'var(--color-theme-displays-ink)' },
};

/** Colours and glyph of a course: the glyph of its first theme, and the colour its author chose or that of the theme. */
export function courseStyle(course: Pick<CourseCard, 'color' | 'themes' | 'title'>): ThemeStyle {
  const style = themeStyle(course.themes[0] ?? course.title);
  return course.color ? { ...style, ...COURSE_COLOR_STYLES[course.color] } : style;
}
