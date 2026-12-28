import { shownSlideOk, slideVarsOk } from '../../slides/format';
import type { CourseDesk, CourseFind } from './types';

/**
 * How the instructor set their panels: the size of the letters, what they typed
 * in the fields, what they searched for and where the lists are scrolled. It
 * changes nothing in the montage, but a learner must see it to follow.
 */

export const DEFAULT_DESK: CourseDesk = {
  font: 13, auto: true, input: '', ending: 'nl', out: -1, problems: 0, raw: [], palette: '', tray: false, trayTop: 0, find: null,
  foldCode: false, foldBottom: false, folds: [], nets: false, names: false, hand: false, probe: null, menu: null, box: null, hover: null,
  cpp: true, cppTop: 0, blocks: null, blocksTray: -1, slide: null, slideVars: {},
};

/** What only lasts the time of a gesture: put away when the workshop changes hands. */
export const DESK_AT_REST = { menu: null, box: null, hover: null } satisfies Partial<CourseDesk>;

/** Those that change many times a second. */
export const SCROLL_KEYS = new Set<keyof CourseDesk>(['out', 'problems', 'trayTop', 'box', 'hover', 'cppTop', 'blocks', 'slideVars']);

const MAX_TEXT = 1000;
const MAX_FOLDS = 500;
const isText = (value: unknown): value is string => typeof value === 'string' && value.length <= MAX_TEXT;
const isPlace = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= -1 && value < 1e7;

function isFind(value: unknown): value is CourseFind | null {
  if (value === null) return true;
  if (typeof value !== 'object') return false;
  const find = value as Record<string, unknown>;
  return isText(find.text) && [find.regex, find.word, find.case].every(option => typeof option === 'boolean');
}

const isFlag = (value: unknown) => typeof value === 'boolean';
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && Math.abs(value) < 1e7;
/** Nothing, or an object whose fields are all well formed. */
const isPlaced = (value: unknown, ok: (given: Record<string, unknown>) => boolean) => value === null || (typeof value === 'object' && ok(value as Record<string, unknown>));

const CHECKS: { [K in keyof CourseDesk]: (value: unknown) => boolean } = {
  font: value => typeof value === 'number' && value >= 8 && value <= 40,
  auto: value => typeof value === 'boolean',
  input: isText,
  ending: value => ['none', 'nl', 'cr', 'both'].includes(value as string),
  out: isPlace,
  problems: isPlace,
  raw: value => Array.isArray(value) && value.length <= 200 && value.every(isText),
  palette: isText,
  tray: value => typeof value === 'boolean',
  trayTop: isPlace,
  find: isFind,
  foldCode: isFlag,
  foldBottom: isFlag,
  folds: value => Array.isArray(value) && value.length <= MAX_FOLDS && value.every(isPlace),
  nets: isFlag,
  names: isFlag,
  hand: isFlag,
  probe: value => isPlaced(value, pins => [pins.a, pins.b].every(pin => pin === null || isText(pin))),
  menu: value => isPlaced(value, menu => isNumber(menu.x) && isNumber(menu.y) && (menu.kind === 'part' || menu.kind === 'wire') && isText(menu.id)),
  box: value => value === null || (Array.isArray(value) && value.length === 4 && value.every(isNumber)),
  hover: value => value === null || isText(value),
  cpp: isFlag,
  cppTop: isPlace,
  blocks: value => isPlaced(value, view => isNumber(view.x) && isNumber(view.y) && isNumber(view.s) && view.s >= 0.1 && view.s <= 10),
  blocksTray: isPlace,
  slide: shownSlideOk,
  slideVars: slideVarsOk,
};

/** What a document says of the panels, without what is not well formed. */
export function cleanDesk(value: unknown): Partial<CourseDesk> {
  if (typeof value !== 'object' || value === null) return {};
  const given = value as Record<string, unknown>;
  return Object.fromEntries(Object.entries(CHECKS).filter(([key, ok]) => Object.hasOwn(given, key) && ok(given[key])).map(([key]) => [key, given[key]]));
}

/** Every entry is known and well formed. */
export function deskOk(value: unknown): boolean {
  return typeof value === 'object' && value !== null && !Array.isArray(value) && Object.keys(cleanDesk(value)).length === Object.keys(value).length;
}

/** What changed, or null. Texts too long to be kept are cut. */
export function diffDesk(before: Partial<CourseDesk>, after: CourseDesk): Partial<CourseDesk> | null {
  const cut = (text: string) => text.slice(0, MAX_TEXT);
  const next: CourseDesk = {
    ...after, input: cut(after.input), palette: cut(after.palette), raw: after.raw.slice(0, 200), folds: after.folds.slice(0, MAX_FOLDS), find: after.find && { ...after.find, text: cut(after.find.text) },
  };
  const changed = (Object.keys(DEFAULT_DESK) as (keyof CourseDesk)[]).filter(key => JSON.stringify(before[key]) !== JSON.stringify(next[key]));
  return changed.length > 0 ? JSON.parse(JSON.stringify(Object.fromEntries(changed.map(key => [key, next[key]])))) as Partial<CourseDesk> : null;
}
