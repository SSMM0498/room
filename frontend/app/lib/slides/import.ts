import { FormulaError, readFormula, readList } from './expression';
import {
  attributeOk, attribute, cssProblem, MAX_SLIDE_CHARS, readMarkup, SLIDE_HEIGHT, SLIDE_WIDTH, slideId, tagOk, VOID_TAGS, walk, writeMarkup,
  type Slide, type SlideElement, type SlideNode,
} from './format';

/**
 * Brings HTML pages to the form of a slide (format.ts): one slide per page, or
 * one per `<section>` when the page has some. What a slide cannot hold is left
 * out, and told.
 */

export type NoticeKind = 'script' | 'link' | 'form' | 'media' | 'external' | 'font' | 'style' | 'formula' | 'animation' | 'too-heavy' | 'empty';
export interface ImportNotice { kind: NoticeKind; count: number; /** What it was, for a formula, an image or a slide. */ names: string[] }
export interface ImportedSlides { slides: Slide[]; notices: ImportNotice[] }

const SVG_SPACE = 'http://www.w3.org/2000/svg';
/** Left out with all they hold, and what is said of it. */
const DROPPED: Record<string, NoticeKind | null> = {
  script: 'script', noscript: null, template: null, style: null, link: null, meta: null, title: null, base: null, head: null, source: null, track: null,
  iframe: 'media', frame: 'media', frameset: 'media', object: 'media', embed: 'media', audio: 'media', video: 'media', canvas: 'media', foreignObject: 'media', math: 'media',
  select: 'form', textarea: 'form', animate: 'animation', animateTransform: 'animation', animateMotion: 'animation', set: 'animation',
};

class Notices {
  readonly list: ImportNotice[] = [];
  add(kind: NoticeKind, name = '') {
    let notice = this.list.find(known => known.kind === kind);
    if (!notice) this.list.push(notice = { kind, count: 0, names: [] });
    notice.count++;
    const short = name.trim().slice(0, 60);
    if (short && notice.names.length < 5 && !notice.names.includes(short)) notice.names.push(short);
  }
}

// --------------------------------------------------------------------- Styles

/** The canvas never changes size: what depends on the window is worked out once. */
function fixUnits(css: string, rem: number): string {
  return css.replace(/(?<![\w#.-])(-?(?:\d+\.?\d*|\.\d+))(d|s|l)?(vw|vh|vmin|vmax|rem)\b/g, (_, amount: string, _kind, unit: string) => {
    const one = unit === 'rem' ? rem : (unit === 'vw' || unit === 'vmax' ? SLIDE_WIDTH : SLIDE_HEIGHT) / 100;
    return `${Math.round(Number(amount) * one * 100) / 100}px`;
  });
}

/** Whether a style for some sizes of window is for the canvas, and what is left of its condition. */
function mediaFor(condition: string): { shown: boolean; rest: string } {
  if (/\bprint\b/i.test(condition)) return { shown: false, rest: '' };
  let shown = true;
  const rest = condition.replace(/\(\s*(min|max)-(width|height)\s*:\s*([\d.]+)px\s*\)/gi, (_, bound: string, side: string, size: string) => {
    const own = side.toLowerCase() === 'width' ? SLIDE_WIDTH : SLIDE_HEIGHT;
    if (bound.toLowerCase() === 'min' ? own < Number(size) : own > Number(size)) shown = false;
    return '';
  }).replace(/\b(only|screen|all|and)\b/gi, ' ').replace(/\s+/g, ' ').trim();
  return { shown, rest: /[<>]|width|height/i.test(rest) ? '' : rest };
}

const rewriteSelector = (selector: string) => selector
  .replace(/(^|[\s,>+~(])(?::root|html|body)(?=$|[\s,>+~.:#[)])/gi, '$1.slide')
  .replace(/\.slide(?:\s*>)?\s+\.slide/g, '.slide');

/** The declarations of a rule, without those that name a file. */
function cleanDeclarations(body: string, notices: Notices): string {
  if (cssProblem(body) === null) return body;
  return body.split(/;(?![^(]*\))/).filter((declaration) => {
    if (cssProblem(declaration) === null) return true;
    notices.add('external', /url\(\s*["']?([^"')]+)/i.exec(declaration)?.[1] ?? '');
    return false;
  }).join(';');
}

/** A style sheet for the canvas only: `body` is the canvas, and nothing comes from elsewhere. */
export function cleanCss(css: string, notices = new Notices(), rem = 16): string {
  let out = '';
  let at = 0;
  let prelude = '';
  /** From an opening bracket to the one that closes it. */
  const block = () => {
    let depth = 0;
    const start = at + 1;
    for (; at < css.length; at++) {
      const char = css[at]!;
      if (char === '"' || char === '\'') at = endOfString(css, at);
      else if (css.startsWith('/*', at)) at = endOfComment(css, at);
      else if (char === '{') depth++;
      else if (char === '}' && --depth === 0) return css.slice(start, at++);
    }
    return css.slice(start);
  };
  while (at < css.length) {
    const char = css[at]!;
    if (css.startsWith('/*', at)) {
      at = endOfComment(css, at) + 1;
    } else if (char === '"' || char === '\'') {
      const end = endOfString(css, at);
      prelude += css.slice(at, end + 1);
      at = end + 1;
    } else if (char === ';') {
      if (/^\s*@import/i.test(prelude)) notices.add(/font/i.test(prelude) ? 'font' : 'external', /["'(]([^"')]+)/.exec(prelude)?.[1]);
      prelude = '';
      at++;
    } else if (char === '{') {
      const head = prelude.trim();
      prelude = '';
      const body = block();
      const rule = /^@([\w-]+)\s*([\s\S]*)$/.exec(head);
      const name = rule?.[1]!.toLowerCase();
      if (!rule) {
        const kept = cleanDeclarations(fixUnits(stripComments(body), rem), notices);
        if (head && kept.trim()) out += `${rewriteSelector(head)}{${kept.trim()}}\n`;
      } else if (name === 'media') {
        const { shown, rest } = mediaFor(rule[2]!);
        if (shown) out += rest ? `@media ${rest}{${cleanCss(body, notices, rem)}}\n` : cleanCss(body, notices, rem);
      } else if (name === 'supports' || name === 'layer') {
        out += `${head}{${cleanCss(body, notices, rem)}}\n`;
      } else if (name!.endsWith('keyframes')) {
        out += `${head}{${cleanDeclarations(fixUnits(stripComments(body), rem), notices).trim()}}\n`;
      } else if (name === 'font-face') notices.add('font', /font-family\s*:\s*["']?([^"';]+)/i.exec(body)?.[1]);
    } else if (char === '}') {
      prelude = '';
      at++;
    } else {
      prelude += char;
      at++;
    }
  }
  if (cssProblem(out) === null) return out;
  notices.add('style');
  return '';
}

function endOfString(css: string, start: number): number {
  for (let at = start + 1; at < css.length; at++) {
    if (css[at] === '\\') at++;
    else if (css[at] === css[start]) return at;
  }
  return css.length;
}
function endOfComment(css: string, start: number): number {
  const end = css.indexOf('*/', start + 2);
  return end < 0 ? css.length : end + 1;
}
function stripComments(css: string): string {
  let out = '';
  for (let at = 0; at < css.length; at++) {
    if (css.startsWith('/*', at)) at = endOfComment(css, at);
    else if (css[at] === '"' || css[at] === '\'') {
      const end = endOfString(css, at);
      out += css.slice(at, end + 1);
      at = end;
    } else out += css[at];
  }
  return out;
}

// -------------------------------------------------------------------- Content

const FORMULAS: Record<string, (value: string) => void> = {
  'data-var': value => void readList(value, '='),
  'data-let': value => void readList(value, '='),
  'data-set': value => void readList(value, '='),
  'data-attr': value => void readList(value, ':'),
  'data-style': value => void readList(value, ':'),
  'data-class': value => void readList(value, ':'),
  'data-text': value => void readFormula(value),
  'data-show': value => void readFormula(value),
  'data-plot': value => void readFormula(value),
};

interface Context { notices: Notices; images: ReadonlyMap<string, string>; rem: number }

const fileName = (address: string) => decodeURIComponent(address.split(/[?#]/)[0]!.split('/').pop() ?? '').toLowerCase();

function attributesOf(element: Element, tag: string, drawing: boolean, context: Context): Array<[string, string]> {
  const { notices } = context;
  const kept: Array<[string, string]> = [];
  for (const { name: written, value: given } of Array.from(element.attributes)) {
    const name = written === 'xlink:href' ? 'href' : written;
    let value = given;
    if (name.startsWith('on')) {
      notices.add('script');
      continue;
    }
    if ((name === 'src' && tag === 'img') || (name === 'href' && tag === 'image')) {
      if (!/^data:/i.test(value)) value = context.images.get(fileName(value)) ?? value;
      if (!attributeOk(tag, name, value, drawing)) {
        notices.add('external', given);
        continue;
      }
    }
    if (name === 'style') value = cleanDeclarations(fixUnits(stripComments(value), context.rem), notices).replace(/[{}]/g, '');
    if (Object.hasOwn(FORMULAS, name)) {
      try {
        FORMULAS[name]!(value);
      } catch (error) {
        notices.add('formula', error instanceof FormulaError ? value : '');
        continue;
      }
    }
    if (/^[a-zA-Z][\w-]*$/.test(name) && !kept.some(([known]) => known === name) && attributeOk(tag, name, value, drawing)) kept.push([name, value]);
  }
  return kept;
}

function convert(nodes: Iterable<ChildNode>, drawing: boolean, context: Context): SlideNode[] {
  const out: SlideNode[] = [];
  const text = (value: string) => {
    if (typeof out[out.length - 1] === 'string') out[out.length - 1] += value;
    else if (value) out.push(value);
  };
  for (const node of nodes) {
    // eslint-disable-next-line no-control-regex -- characters a page cannot show
    if (node.nodeType === 3) text((node.textContent ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, ''));
    if (node.nodeType !== 1) continue;
    const element = node as Element;
    const tag = element.localName;
    if (Object.hasOwn(DROPPED, tag) && !(drawing && tag === 'title')) {
      const kind = DROPPED[tag];
      if (kind) context.notices.add(kind, element.getAttribute('src') ?? '');
      continue;
    }
    if (tag === 'input' && element.getAttribute('type')?.toLowerCase() !== 'range') {
      context.notices.add('form');
      continue;
    }
    const inDrawing = element.namespaceURI === SVG_SPACE;
    if (!tagOk(tag, drawing) || (inDrawing && !drawing && tag !== 'svg')) {
      if (tag === 'a') context.notices.add('link', element.getAttribute('href') ?? '');
      // Its content stays, without it.
      for (const child of convert(element.childNodes, drawing, context)) {
        if (typeof child === 'string') text(child);
        else out.push(child);
      }
      continue;
    }
    const attrs = attributesOf(element, tag, inDrawing, context);
    if (tag === 'input') attrs.splice(0, attrs.length, ['type', 'range'], ...attrs.filter(([name]) => name !== 'type'));
    if (tag === 'img' && !attrs.some(([name]) => name === 'src')) continue;
    out.push({ tag, attrs, children: VOID_TAGS.has(tag) ? [] : convert(element.childNodes, inDrawing, context) });
  }
  return out;
}

const textOf = (nodes: SlideNode[]): string => nodes.map(node => (typeof node === 'string' ? node : textOf(node.children))).join('');

/** Without the blank lines of the file before and after. */
function trimmed(nodes: SlideNode[]): SlideNode[] {
  const list = nodes.slice();
  if (typeof list[0] === 'string') list[0] = list[0].trimStart();
  const last = list.length - 1;
  if (typeof list[last] === 'string') list[last] = list[last].trimEnd();
  return list.filter(node => node !== '');
}

function titleOf(nodes: SlideNode[]): string {
  let title = '';
  walk(nodes, (element) => { if (!title && /^h[1-3]$/.test(element.tag)) title = textOf(element.children); });
  return title;
}

/** The sections of a page that are its slides: side by side, wherever they are. */
function sectionsOf(body: Element): Element[] {
  const first = body.querySelector('section');
  const parent = first?.parentElement;
  if (!parent) return [];
  const sections = Array.from(parent.children).filter(child => child.localName === 'section');
  // A section that only holds others is a group of slides.
  return sections.flatMap((section) => {
    const inside = Array.from(section.children);
    return inside.length > 0 && inside.every(child => child.localName === 'section') ? inside : [section];
  });
}

/** One page: `name` is that of its file, and `images` the files given with it, by name in lower case. */
export function importPage(source: string, name: string, images: ReadonlyMap<string, string> = new Map(), notices = new Notices()): Slide[] {
  const page = new DOMParser().parseFromString(source, 'text/html');
  const styles = Array.from(page.querySelectorAll('style')).filter(style => !style.closest('section, svg')).map(style => style.textContent ?? '').join('\n');
  for (const link of Array.from(page.querySelectorAll('link[rel~=stylesheet]'))) notices.add(/font/i.test(link.getAttribute('href') ?? '') ? 'font' : 'external', link.getAttribute('href') ?? '');
  for (const { name: attr } of Array.from(page.body.attributes)) if (attr.startsWith('on')) notices.add('script');
  // Scripts are often in the head, or after the last section.
  const scripts = page.querySelectorAll('script').length;

  const rem = Number(/(?:^|[}\s,])(?:html|:root)\s*\{[^}]*font-size\s*:\s*([\d.]+)px/i.exec(styles)?.[1]) || 16;
  const sections = sectionsOf(page.body);
  const parts = sections.length > 0 ? sections : [page.body];
  const seen = parts.reduce((count, part) => count + part.querySelectorAll('script').length, 0);
  for (let i = seen; i < scripts; i++) notices.add('script');
  const common = cleanCss(styles, notices, rem);

  return parts.flatMap((part, index) => {
    const context: Context = { notices, images, rem };
    const own = Array.from(part.querySelectorAll('style')).filter(style => style.closest('section')).map(style => style.textContent ?? '').join('\n');
    const css = [common, own && cleanCss(own, notices, rem)].filter(Boolean).join('\n');
    const content = trimmed(convert(part.childNodes, false, context));
    const root: SlideElement = { tag: part.localName === 'section' ? 'section' : 'div', attrs: attributesOf(part, 'section', false, context), children: content };
    // A page without a style of its own gets the layout of rOOm's slides.
    const classes = attribute(root, 'class') ?? '';
    if (!css && !/\bkit\b/.test(classes)) root.attrs = [['class', `kit ${classes}`.trim()], ...root.attrs.filter(([attr]) => attr !== 'class')];
    const html = writeMarkup(part.localName === 'section' || root.attrs.length > 0 ? [root] : content).trim();
    const number = parts.length > 1 ? ` ${index + 1}` : '';
    const title = (part.getAttribute('data-title') || part.getAttribute('aria-label') || titleOf(content) || (page.title && page.title + number) || name.replace(/\.html?$/i, '') + number)
      .replace(/\s+/g, ' ').trim().slice(0, 120);
    if (!textOf(content).trim() && !/<(?:img|svg|input)\b/.test(html)) {
      notices.add('empty', title);
      return [];
    }
    if (html.length + css.length > MAX_SLIDE_CHARS || !readMarkup(html)) {
      notices.add('too-heavy', title);
      return [];
    }
    return [{ id: slideId({ title, html, css }), title, html, css }];
  });
}

/** Several files at once: the pages, and the images they show. */
export function importPages(pages: Array<{ name: string; text: string }>, images: ReadonlyMap<string, string> = new Map()): ImportedSlides {
  const notices = new Notices();
  const slides = pages.flatMap(page => importPage(page.text, page.name, images, notices));
  return { slides, notices: notices.list };
}

/** Slides as one page: brought back by `importPages`, and readable by any browser. */
export function slidesToPage(slides: Slide[], title: string): string {
  const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const sections = slides.map((slide) => {
    // Each slide keeps its own style: it is inside its section.
    const style = slide.css ? `<style>\n${slide.css}</style>\n` : '';
    const root = /^<section([^>]*)>([\s\S]*)<\/section>$/.exec(slide.html);
    const single = root && !root[2]!.includes('<section');
    return single
      ? `<section data-title="${escape(slide.title)}"${root[1]}>\n${style}${root[2]}\n</section>`
      : `<section data-title="${escape(slide.title)}">\n${style}${slide.html}\n</section>`;
  });
  return `<!DOCTYPE html>\n<html>\n<head>\n<meta charset="utf-8">\n<title>${escape(title)}</title>\n</head>\n<body>\n${sections.join('\n\n')}\n</body>\n</html>\n`;
}
