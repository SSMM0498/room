import { NAME, type SlideScope } from './expression';

/**
 * A slide of a course: a page drawn on a canvas of 1280 × 720, in a very strict
 * form of HTML. There is nothing in it that runs, nothing that loads from
 * somewhere else: only the tags and attributes listed here, always written the
 * same way (`writeMarkup`). `readMarkup` refuses everything else, so what a
 * recording carries can be checked without a browser, and is drawn element by
 * element (stage.ts) without ever being read as HTML.
 *
 * Any page is brought to this form when it is imported (import.ts). An editor, or
 * an assistant that writes slides, only has to give the same HTML.
 */

export const SLIDE_WIDTH = 1280;
export const SLIDE_HEIGHT = 720;
export const MAX_SLIDES = 60;
export const MAX_SLIDE_CHARS = 500_000;
export const MAX_SLIDES_CHARS = 5_000_000;
export const MAX_STEPS = 40;
const MAX_NODES = 6000;
const MAX_NESTING = 60;

export interface Slide {
  /** Made from its content (`slideId`): the same slide has the same id everywhere. */
  id: string;
  title: string;
  html: string;
  css: string;
}

/** What is shown of the slides, at one instant of a course. */
export interface ShownSlide { id: string; step: number; large: boolean }

export type SlideNode = string | SlideElement;
export interface SlideElement { tag: string; attrs: Array<[string, string]>; children: SlideNode[] }

const words = (list: string) => new Set(list.trim().split(/\s+/));

export const VOID_TAGS = words('br hr img input col wbr');
const HTML_TAGS = words(`
  article aside b blockquote br button caption cite code col colgroup dd del div dl dt em figcaption figure footer h1 h2 h3 h4 h5 h6
  header hr i img input ins kbd label li main mark ol output p pre q s samp section small span strong sub sup table tbody td tfoot th thead time tr u ul var wbr svg
`);
const SVG_TAGS = words(`
  svg g path rect circle ellipse line polyline polygon text tspan textPath defs linearGradient radialGradient stop clipPath mask pattern marker symbol use image title desc
  filter feGaussianBlur feOffset feMerge feMergeNode feColorMatrix feFlood feComposite feDropShadow feBlend
`);

/** What a formula may change in a drawing (`data-attr`), besides the style. */
export const DRAWN_ATTRS = words(`
  x y x1 y1 x2 y2 cx cy r rx ry dx dy width height d points transform offset opacity fill fill-opacity stroke stroke-width stroke-opacity
  stroke-dasharray stroke-dashoffset stop-color stop-opacity font-size rotate startOffset
`);
const SVG_ATTRS = new Set([...DRAWN_ATTRS, ...words(`
  viewBox preserveAspectRatio fill-rule clip-rule clip-path mask filter stroke-linecap stroke-linejoin stroke-miterlimit vector-effect text-anchor dominant-baseline
  alignment-baseline baseline-shift font-family font-weight font-style letter-spacing word-spacing text-decoration textLength lengthAdjust gradientUnits gradientTransform spreadMethod fx fy fr
  patternUnits patternContentUnits patternTransform clipPathUnits maskUnits maskContentUnits markerWidth markerHeight markerUnits refX refY orient marker-start marker-mid marker-end
  filterUnits primitiveUnits in in2 result stdDeviation mode operator type values flood-color flood-opacity k1 k2 k3 k4 paint-order pathLength visibility display color overflow
`)]);
const HTML_ATTRS = words('colspan rowspan span start reversed value width height datetime scope');
const COMMON_ATTRS = words('class id style title lang dir role hidden');
/** What makes a slide move: read by stage.ts. */
export const ACTIVE_ATTRS = words('data-step data-var data-let data-set data-text data-attr data-style data-class data-show data-plot data-plot-x data-plot-y data-plot-box');
const INPUT_ATTRS = words('type name min max step value');

const IMAGE = /^data:image\/(png|jpe?g|gif|webp|avif|svg\+xml)[;,]/i;
const LOCAL = /^#[\w.-]+$/;

/** Why a style cannot be taken, or null. It may name no file: only an image it holds, or a part of the drawing. */
export function cssProblem(css: string): 'external' | 'unknown' | null {
  const plain = css
    .replace(/\\([0-9a-f]{1,6})\s?/gi, (_, code: string) => String.fromCodePoint(Math.min(0x10FFFF, parseInt(code, 16) || 0xFFFD)))
    .replace(/\\/g, '')
    .toLowerCase();
  if (/@import|@font-face|@namespace|@charset|image-set\(|(?:^|[^\w-])(?:src|image|cross-fade|element)\(|https?:|ftp:|javascript:|expression\(|-moz-binding|behavior\s*:/.test(plain)) return 'external';
  for (const { index } of plain.matchAll(/url\(/g)) {
    if (!/^url\(\s*["']?\s*(?:data:image\/|#)/.test(plain.slice(index, index + 40))) return 'external';
  }
  return /<|:host|::part|::slotted/.test(plain) ? 'unknown' : null;
}

/** Whether a slide may carry this attribute. `drawing`: inside an `<svg>`. */
export function attributeOk(tag: string, name: string, value: string, drawing: boolean): boolean {
  if (name === 'style') return !/[{}]/.test(value) && cssProblem(value) === null;
  if (COMMON_ATTRS.has(name) || ACTIVE_ATTRS.has(name) || /^aria-[a-z]+$/.test(name)) return true;
  if (name === 'src') return tag === 'img' && IMAGE.test(value);
  if (name === 'alt') return tag === 'img';
  if (tag === 'input') return INPUT_ATTRS.has(name) && (name !== 'type' || value === 'range') && (name !== 'name' || NAME.test(value));
  if (drawing) {
    if (name === 'href') return tag === 'image' ? IMAGE.test(value) : ['use', 'textPath', 'linearGradient', 'radialGradient', 'pattern'].includes(tag) && LOCAL.test(value);
    return SVG_ATTRS.has(name) && cssProblem(value) === null;
  }
  return HTML_ATTRS.has(name);
}

/** Whether a slide may hold this tag there. */
export const tagOk = (tag: string, drawing: boolean) => (drawing ? SVG_TAGS : HTML_TAGS).has(tag);

// ------------------------------------------------------------------- Writing

const escapeText = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escapeValue = (text: string) => escapeText(text).replace(/"/g, '&quot;');

export function writeMarkup(nodes: SlideNode[]): string {
  return nodes.map((node) => {
    if (typeof node === 'string') return escapeText(node);
    const open = `<${node.tag}${node.attrs.map(([name, value]) => ` ${name}="${escapeValue(value)}"`).join('')}>`;
    return VOID_TAGS.has(node.tag) ? open : `${open}${writeMarkup(node.children)}</${node.tag}>`;
  }).join('');
}

// ------------------------------------------------------------------- Reading

const PIECE = /([^<>]+)|<\/([a-zA-Z][a-zA-Z0-9]*)>|<([a-zA-Z][a-zA-Z0-9]*)((?: [a-zA-Z][\w-]*="[^"<>]*")*)>/y;
const ENTITY = /&(amp|lt|gt|quot);/g;
const LOOSE = /&(?!(?:amp|lt|gt|quot);)/;
const CHARACTERS: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"' };
const unescape = (text: string) => text.replace(ENTITY, (_, name: string) => CHARACTERS[name]!);

/** The content of a slide, or null when it is not written in the form above. */
export function readMarkup(html: string): SlideNode[] | null {
  const root: SlideNode[] = [];
  const open: Array<{ element: SlideElement; drawing: boolean }> = [];
  let count = 0;
  PIECE.lastIndex = 0;
  while (PIECE.lastIndex < html.length) {
    const found = PIECE.exec(html);
    if (!found || ++count > MAX_NODES * 2) return null;
    const [, text, closed, tag, attributes] = found;
    const inside = open[open.length - 1];
    const siblings = inside?.element.children ?? root;
    if (text !== undefined) {
      if (LOOSE.test(text)) return null;
      siblings.push(unescape(text));
    } else if (closed !== undefined) {
      if (inside?.element.tag !== closed) return null;
      open.pop();
    } else {
      const drawing = inside?.drawing ?? false;
      if (!tagOk(tag!, drawing)) return null;
      const element: SlideElement = { tag: tag!, attrs: [], children: [] };
      const known = new Set<string>();
      for (const [, name, written] of attributes!.matchAll(/ ([a-zA-Z][\w-]*)="([^"<>]*)"/g)) {
        const value = unescape(written!);
        if (LOOSE.test(written!) || known.has(name!) || !attributeOk(tag!, name!, value, drawing || tag === 'svg')) return null;
        known.add(name!);
        element.attrs.push([name!, value]);
      }
      if (tag === 'input' && !element.attrs.some(([name, value]) => name === 'type' && value === 'range')) return null;
      siblings.push(element);
      if (!VOID_TAGS.has(tag!)) open.push({ element, drawing: drawing || tag === 'svg' });
      if (open.length > MAX_NESTING) return null;
    }
  }
  return open.length === 0 ? root : null;
}

export function walk(nodes: SlideNode[], visit: (element: SlideElement) => void) {
  for (const node of nodes) {
    if (typeof node === 'string') continue;
    visit(node);
    walk(node.children, visit);
  }
}

export const attribute = (element: SlideElement, name: string) => element.attrs.find(([known]) => known === name)?.[1];

/** From which step to which an element is shown: `data-step="2"`, or `"2-4"`. */
export function stepsOf(value: string): [number, number] {
  const [, from, to] = /^\s*(\d{1,2})(?:\s*-\s*(\d{1,2}))?\s*$/.exec(value) ?? [];
  return from === undefined ? [0, Infinity] : [Number(from), to === undefined ? Infinity : Number(to)];
}

/** How many times the instructor can go forward in a slide before the next one. */
export function stepCount(slide: Pick<Slide, 'html'>): number {
  let last = 0;
  for (const [, value] of slide.html.matchAll(/ data-step="([^"]*)"/g)) {
    const [from, to] = stepsOf(value!);
    last = Math.max(last, from, to === Infinity ? 0 : to + 1);
  }
  return Math.min(MAX_STEPS, last);
}

// -------------------------------------------------------------------- Checks

/** Two 32-bit sums of the content: short, and different for different slides. */
export function slideId(slide: Omit<Slide, 'id'>): string {
  let a = 0x811C9DC5;
  let b = 5381;
  const text = `${slide.title}\u0000${slide.css}\u0000${slide.html}`;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    a = Math.imul(a ^ code, 0x01000193) >>> 0;
    b = (Math.imul(b, 33) + code) >>> 0;
  }
  return `s${a.toString(36)}${b.toString(36)}`;
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
export const isSlideId = (value: unknown): value is string => typeof value === 'string' && /^s[a-z0-9]{4,20}$/.test(value);

/** A slide someone sent, or null when it is not one. */
export function checkSlide(id: unknown, slide: unknown): Slide | null {
  if (!isSlideId(id) || !isObject(slide)) return null;
  const { title, html, css } = slide;
  if (typeof title !== 'string' || title.length > 200 || typeof html !== 'string' || typeof css !== 'string') return null;
  if (html.length + css.length > MAX_SLIDE_CHARS || cssProblem(css) !== null || readMarkup(html) === null) return null;
  return { id, title, html, css };
}

/** The slides of a recording: a few, of a reasonable size, all well formed. */
export function slidesOk(slides: unknown): boolean {
  if (slides === undefined) return true;
  if (!isObject(slides)) return false;
  const all = Object.entries(slides);
  if (all.length > MAX_SLIDES) return false;
  let size = 0;
  for (const [id, slide] of all) {
    const checked = checkSlide(id, slide);
    if (!checked) return false;
    size += checked.html.length + checked.css.length;
  }
  return size <= MAX_SLIDES_CHARS;
}

export function shownSlideOk(value: unknown): value is ShownSlide | null {
  if (value === null) return true;
  return isObject(value) && isSlideId(value.id) && Number.isInteger(value.step) && (value.step as number) >= 0 && (value.step as number) <= MAX_STEPS && typeof value.large === 'boolean';
}

/** The settings of a slide that were moved. */
export function slideVarsOk(value: unknown): value is SlideScope {
  if (!isObject(value)) return false;
  const all = Object.entries(value);
  return all.length <= 40 && all.every(([name, given]) => NAME.test(name) && name !== '__proto__'
    && (typeof given === 'boolean' || (typeof given === 'number' && Number.isFinite(given)) || (typeof given === 'string' && given.length <= 200)));
}

/** Everything that can be read on the slides, for the pre-sort. Attributes that name a language of the web are not text. */
export function slideTexts(slides: Record<string, Slide> | undefined): string[] {
  return Object.values(slides ?? {}).flatMap((slide) => {
    const found: string[] = [slide.title];
    const read = (nodes: SlideNode[]) => {
      let line = '';
      for (const node of nodes) {
        if (typeof node === 'string') line += node;
        else {
          for (const [name, value] of node.attrs) if (['title', 'alt', 'aria-label', 'data-text', 'data-var', 'data-set'].includes(name)) found.push(value);
          read(node.children);
        }
      }
      if (line.trim()) found.push(line.trim());
    };
    read(readMarkup(slide.html) ?? []);
    for (const [, text] of slide.css.matchAll(/content\s*:\s*["']([^"']*)/gi)) found.push(text!);
    return found;
  });
}

/** Whether a slide holds an image: nothing can say automatically what it shows. */
export function slideHasImage(slide: Slide): boolean {
  return /data:image\//i.test(slide.html) || /data:image\//i.test(slide.css);
}

/** Only the slides named by what is left of a recording. */
export function usedSlides(slides: Record<string, Slide> | undefined, ...documents: unknown[]): Record<string, Slide> | undefined {
  if (!slides) return undefined;
  const named = new Set<unknown>();
  JSON.stringify(documents, (key, value) => {
    if (key === 'slide' && isObject(value)) named.add(value.id);
    return value;
  });
  const kept = Object.entries(slides).filter(([id]) => named.has(id));
  return kept.length > 0 ? Object.fromEntries(kept) : undefined;
}
