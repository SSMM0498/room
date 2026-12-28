import { type Formula, readFormula, readList, type SlideScope, type SlideValue } from './expression';
import { cssProblem, DRAWN_ATTRS, MAX_STEPS, readMarkup, SLIDE_HEIGHT, SLIDE_WIDTH, stepsOf, type Slide, type SlideNode } from './format';
import { SLIDE_STYLE } from './kit';

/**
 * Draws a slide in an element of the page, apart from it (a shadow root): its
 * style changes nothing around. The page is built element by element from what
 * `readMarkup` accepted; the text of the slide is never read as HTML, and
 * nothing of it runs. What moves is worked out here, from its formulas.
 *
 * - `data-step="2"`: shown from the second step on (`"2-4"`: until the fourth).
 * - `<input type="range" name="R">`: a setting. `data-var="mode = 'series'"`: another, changed by buttons (`data-set`).
 * - `data-let="I = 5 / R"`: values worked out from the settings, in the order of the page.
 * - `data-text`, `data-show`, `data-attr="cx: x"`, `data-style="opacity: b"`, `data-class="hot: I > 0.02"`: what they change.
 * - `data-plot="5 / x"` on a `<path>`: a curve, with `data-plot-x="100 1000"`, `data-plot-y="0 50"` and `data-plot-box="left top width height"`.
 *
 * The formulas also know `step`, `t` (seconds since the slide is shown) and `lang`.
 */

const SVG_SPACE = 'http://www.w3.org/2000/svg';
const PLOT_POINTS = 160;

export interface SlideShown {
  step: number;
  /** The settings that were moved; the others are as the slide says. */
  vars: SlideScope;
  dark: boolean;
  /** Time goes on for what moves by itself. */
  playing: boolean;
  /** Only looked at: the settings do not move. */
  still?: boolean;
  lang: string;
}

export class SlideStage {
  private readonly root: ShadowRoot;
  private readonly canvas = document.createElement('div');
  private readonly page = document.createElement('div');
  private readonly own = document.createElement('style');
  private slide: Slide | null = null;
  private shown: SlideShown = { step: 0, vars: {}, dark: false, playing: false, lang: 'en' };
  private initial: SlideScope = {};
  private lets: Array<{ name: string; read: Formula }> = [];
  private updates: Array<(scope: SlideScope) => void> = [];
  private moves = false;
  private seconds = 0;
  private frame = 0;
  private lastFrame = 0;
  private readonly size: ResizeObserver;

  constructor(private readonly host: HTMLElement, private readonly onSet?: (vars: SlideScope) => void) {
    this.root = host.shadowRoot ?? host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = SLIDE_STYLE;
    this.canvas.className = 'canvas';
    this.page.className = 'slide';
    this.canvas.append(this.page);
    this.root.replaceChildren(style, this.own, this.canvas);
    // The arrows move a setting: the page around must not take them for its own shortcuts.
    this.root.addEventListener('keydown', (event) => {
      if (event.target instanceof HTMLInputElement || (event.target instanceof HTMLButtonElement && ['Enter', ' '].includes((event as KeyboardEvent).key))) event.stopPropagation();
    });
    this.size = new ResizeObserver(() => this.fit());
    this.size.observe(host);
    this.fit();
  }

  /** What one unit of the canvas measures on screen. */
  get scale(): number {
    return this.host.clientWidth / SLIDE_WIDTH;
  }

  show(slide: Slide | null, shown: SlideShown): void {
    if (slide?.id !== this.slide?.id) this.build(slide);
    this.shown = shown;
    this.page.classList.toggle('dark', shown.dark);
    for (const setting of this.page.querySelectorAll<HTMLButtonElement | HTMLInputElement>('button[data-set],input')) setting.disabled = !!shown.still;
    this.page.lang = shown.lang;
    this.update();
    this.run();
  }

  dispose(): void {
    cancelAnimationFrame(this.frame);
    this.size.disconnect();
  }

  private fit() {
    this.canvas.style.setProperty('transform', `scale(${this.scale})`, 'important');
  }

  private build(slide: Slide | null) {
    this.slide = slide;
    this.initial = {};
    this.lets = [];
    this.updates = [];
    this.moves = false;
    this.seconds = 0;
    // Checked again: a slide may come from anywhere, and be shown before a server saw it.
    this.own.textContent = slide && cssProblem(slide.css) === null ? slide.css : '';
    this.page.replaceChildren(...this.draw(slide ? readMarkup(slide.html) ?? [] : [], false));
  }

  private draw(nodes: SlideNode[], drawing: boolean): Node[] {
    return nodes.map((node) => {
      if (typeof node === 'string') return document.createTextNode(node);
      const inDrawing = drawing || node.tag === 'svg';
      const element = inDrawing ? document.createElementNS(SVG_SPACE, node.tag) : document.createElement(node.tag);
      for (const [name, value] of node.attrs) element.setAttribute(name, value);
      if (element instanceof HTMLButtonElement) element.type = 'button';
      element.append(...this.draw(node.children, inDrawing));
      for (const [name, value] of node.attrs) {
        try {
          this.wire(element, name, value);
        } catch {
          // A formula that is not understood moves nothing; the rest of the slide does.
        }
      }
      return element;
    });
  }

  private formula(text: string): Formula {
    const { read, names } = readFormula(text);
    if (names.has('t')) this.moves = true;
    return read;
  }

  private list(text: string, sign: '=' | ':') {
    const list = readList(text, sign);
    if (list.some(({ names }) => names.has('t'))) this.moves = true;
    return list;
  }

  private wire(element: HTMLElement | SVGElement, name: string, value: string) {
    switch (name) {
      case 'data-step': {
        const [from, to] = stepsOf(value);
        this.updates.push(scope => element.toggleAttribute('data-off', Number(scope.step) < from || Number(scope.step) > to));
        break;
      }
      case 'data-var':
        for (const { name: variable, read } of this.list(value, '=')) this.initial[variable] = read({ ...this.initial });
        break;
      case 'data-let':
        this.lets.push(...this.list(value, '='));
        break;
      case 'data-text': {
        const read = this.formula(value);
        this.updates.push((scope) => {
          const text = String(read(scope));
          if (element.textContent !== text) element.textContent = text;
        });
        break;
      }
      case 'data-show': {
        const read = this.formula(value);
        this.updates.push(scope => element.toggleAttribute('data-hide', !read(scope)));
        break;
      }
      case 'data-class':
        for (const { name: className, read } of this.list(value, ':')) this.updates.push(scope => element.classList.toggle(className, Boolean(read(scope))));
        break;
      case 'data-style':
        for (const { name: property, read } of this.list(value, ':')) {
          this.updates.push((scope) => {
            const given = String(read(scope));
            if (cssProblem(given) === null) element.style.setProperty(property, given);
          });
        }
        break;
      case 'data-attr':
        for (const { name: attr, read } of this.list(value, ':')) {
          if (!DRAWN_ATTRS.has(attr)) continue;
          this.updates.push((scope) => {
            const given = String(read(scope));
            if (cssProblem(given) === null && element.getAttribute(attr) !== given) element.setAttribute(attr, given);
          });
        }
        break;
      case 'data-plot':
        this.plot(element, this.formula(value));
        break;
      case 'data-set': {
        const list = this.list(value, '=');
        this.updates.push(scope => element.setAttribute('aria-pressed', String(list.every(({ name: variable, read }) => String(scope[variable]) === String(read(scope))))));
        element.addEventListener('click', (event) => {
          event.stopPropagation();
          const scope = this.scope();
          this.set(Object.fromEntries(list.map(({ name: variable, read }) => [variable, read(scope)])));
        });
        break;
      }
      case 'name': {
        if (!(element instanceof HTMLInputElement)) break;
        this.initial[value] = element.valueAsNumber;
        element.addEventListener('input', () => this.set({ [value]: element.valueAsNumber }));
        this.updates.push((scope) => {
          element.value = String(scope[value]);
          const width = Number(element.max || 100) - Number(element.min || 0);
          element.style.setProperty('--p', `${width > 0 ? (element.valueAsNumber - Number(element.min || 0)) / width * 100 : 0}%`);
        });
        break;
      }
    }
  }

  private plot(element: HTMLElement | SVGElement, read: Formula) {
    const numbers = (name: string, otherwise: number[]) => {
      const given = (element.getAttribute(name) ?? '').trim().split(/[\s,]+/).map(Number);
      return given.length === otherwise.length && given.every(Number.isFinite) ? given : otherwise;
    };
    const [fromX, toX] = numbers('data-plot-x', [0, 1]) as [number, number];
    const [fromY, toY] = numbers('data-plot-y', [0, 1]) as [number, number];
    const [left, top, width, height] = numbers('data-plot-box', [0, 0, 100, 100]) as [number, number, number, number];
    this.updates.push((scope) => {
      let path = '';
      for (let i = 0; i <= PLOT_POINTS; i++) {
        const x = fromX + (toX - fromX) * i / PLOT_POINTS;
        const y = Number(read({ ...scope, x }));
        const share = Math.min(1.02, Math.max(-0.02, (y - fromY) / (toY - fromY || 1)));
        path += `${i === 0 ? 'M' : 'L'}${(left + width * i / PLOT_POINTS).toFixed(1)} ${(top + height * (1 - share)).toFixed(1)}`;
      }
      if (element.getAttribute('d') !== path) element.setAttribute('d', path);
    });
  }

  /** Only the settings of this slide, whatever was asked. */
  private scope(): SlideScope {
    const scope: SlideScope = { ...this.initial };
    for (const [name, value] of Object.entries(this.shown.vars)) if (Object.hasOwn(this.initial, name)) scope[name] = value;
    scope.step = Math.min(MAX_STEPS, this.shown.step);
    scope.t = this.seconds;
    scope.lang = this.shown.lang;
    for (const { name, read } of this.lets) scope[name] = read(scope);
    return scope;
  }

  private set(changes: Record<string, SlideValue>) {
    const known = Object.entries(changes).filter(([name]) => Object.hasOwn(this.initial, name));
    if (known.length === 0) return;
    const vars = { ...this.shown.vars, ...Object.fromEntries(known) };
    this.shown = { ...this.shown, vars };
    this.update();
    this.onSet?.(vars);
  }

  private update() {
    const scope = this.scope();
    for (const update of this.updates) update(scope);
  }

  /** What depends on the time goes on while the course does. */
  private run() {
    cancelAnimationFrame(this.frame);
    this.lastFrame = 0;
    if (!this.moves || !this.shown.playing || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const next = (now: number) => {
      this.frame = requestAnimationFrame(next);
      if (this.lastFrame) this.seconds += Math.min(0.1, (now - this.lastFrame) / 1000);
      this.lastFrame = now;
      this.update();
    };
    this.frame = requestAnimationFrame(next);
  }
}

export const SLIDE_RATIO = SLIDE_WIDTH / SLIDE_HEIGHT;
