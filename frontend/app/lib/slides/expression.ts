/**
 * The formulas of a slide (`data-text="fmt(5 / R * 1000, 1) + ' mA'"`): numbers,
 * texts, comparisons and a few functions, read here and never run as a program.
 */

export type SlideValue = number | string | boolean;
export type SlideScope = Record<string, SlideValue>;
export type Formula = (scope: SlideScope) => SlideValue;

export class FormulaError extends Error {}

const MAX_LENGTH = 2000;
const MAX_DEPTH = 60;
export const NAME = /^[A-Za-z_]\w{0,30}$/;

const number = (value: SlideValue | undefined): number => {
  const read = typeof value === 'string' ? Number(value) : Number(value ?? 0);
  return Number.isFinite(read) ? read : 0;
};

/** A number as it is written in the language of the page. */
export function writeNumber(value: number, digits: number, locale: string): string {
  const places = Math.min(6, Math.max(0, Math.round(digits)));
  return value.toLocaleString(locale === 'fr' ? 'fr-FR' : 'en-US', { minimumFractionDigits: places, maximumFractionDigits: places });
}

const FUNCTIONS: Record<string, (args: SlideValue[], scope: SlideScope) => SlideValue> = {
  min: args => Math.min(...args.map(number)),
  max: args => Math.max(...args.map(number)),
  abs: ([a]) => Math.abs(number(a)),
  round: ([a, digits]) => Math.round(number(a) * 10 ** number(digits)) / 10 ** number(digits),
  floor: ([a]) => Math.floor(number(a)),
  ceil: ([a]) => Math.ceil(number(a)),
  sqrt: ([a]) => Math.sqrt(Math.max(0, number(a))),
  exp: ([a]) => Math.exp(Math.min(700, number(a))),
  log: ([a]) => (number(a) > 0 ? Math.log(number(a)) : 0),
  sin: ([a]) => Math.sin(number(a)),
  cos: ([a]) => Math.cos(number(a)),
  /** `clamp(value, lowest, highest)` */
  clamp: ([a, low, high]) => Math.min(number(high), Math.max(number(low), number(a))),
  /** `map(value, from, to, newFrom, newTo)`: as in Arduino, without rounding. */
  map: ([a, from, to, low, high]) => {
    const width = number(to) - number(from);
    return width === 0 ? number(low) : number(low) + (number(a) - number(from)) / width * (number(high) - number(low));
  },
  /** `fmt(value, decimals)`: a number written for the reader. */
  fmt: ([a, digits], scope) => writeNumber(number(a), number(digits), String(scope.lang ?? 'en')),
  /** `pick(index, a, b, c…)` */
  pick: ([index, ...choices]) => choices[Math.min(choices.length - 1, Math.max(0, Math.round(number(index))))] ?? '',
};

type Token = { k: 'num'; v: number } | { k: 'str'; v: string } | { k: 'name'; v: string } | { k: 'op'; v: string };

const TOKENS = /\s*(?:(\d+(?:\.\d+)?(?:e[+-]?\d+)?|\.\d+)|'([^']*)'|"([^"]*)"|([A-Za-z_]\w*)|(<=|>=|==|!=|&&|\|\||\*\*|[-+*/%<>!?:(),;=]))/y;

function tokenize(text: string): Token[] {
  if (text.length > MAX_LENGTH) throw new FormulaError(text.slice(0, 40));
  const tokens: Token[] = [];
  TOKENS.lastIndex = 0;
  const end = text.trimEnd().length;
  while (TOKENS.lastIndex < end) {
    const at = TOKENS.lastIndex;
    const found = TOKENS.exec(text);
    if (!found) throw new FormulaError(text.slice(at, at + 40).trim());
    const [, num, single, double, name, op] = found;
    if (num !== undefined) tokens.push({ k: 'num', v: Number(num) });
    else if (single !== undefined || double !== undefined) tokens.push({ k: 'str', v: (single ?? double)! });
    else if (name !== undefined) tokens.push({ k: 'name', v: name });
    else tokens.push({ k: 'op', v: op! });
  }
  return tokens;
}

const BINARY: Array<Record<string, (a: SlideValue, b: SlideValue) => SlideValue>> = [
  { '==': (a, b) => (typeof a === 'string' || typeof b === 'string' ? String(a) === String(b) : number(a) === number(b)), '!=': (a, b) => (typeof a === 'string' || typeof b === 'string' ? String(a) !== String(b) : number(a) !== number(b)) },
  { '<': (a, b) => number(a) < number(b), '<=': (a, b) => number(a) <= number(b), '>': (a, b) => number(a) > number(b), '>=': (a, b) => number(a) >= number(b) },
  { '+': (a, b) => (typeof a === 'string' || typeof b === 'string' ? String(a) + String(b) : number(a) + number(b)), '-': (a, b) => number(a) - number(b) },
  { '*': (a, b) => number(a) * number(b), '/': (a, b) => (number(b) === 0 ? 0 : number(a) / number(b)), '%': (a, b) => (number(b) === 0 ? 0 : number(a) % number(b)) },
];

class Reader {
  private at = 0;
  private depth = 0;
  readonly names = new Set<string>();
  private readonly tokens: Token[];
  private readonly text: string;

  constructor(tokens: Token[], text: string) {
    this.tokens = tokens;
    this.text = text;
  }

  get done() { return this.at >= this.tokens.length; }

  fail(): never { throw new FormulaError(this.text.slice(0, 80)); }

  take(op: string): boolean {
    const token = this.tokens[this.at];
    if (token?.k !== 'op' || token.v !== op) return false;
    this.at++;
    return true;
  }

  expect(op: string) { if (!this.take(op)) this.fail(); }

  /** A name on the left of `=` or `:`; those of CSS and SVG may have dashes. */
  name(): string {
    let name = '';
    for (let first = true; ; first = false) {
      const token = this.tokens[this.at];
      if (token?.k === 'name') name += token.v;
      else if (token?.k === 'op' && token.v === '-') name += '-';
      else if (first) this.fail();
      else return name;
      this.at++;
    }
  }

  formula(): Formula {
    if (++this.depth > MAX_DEPTH) this.fail();
    const test = this.either();
    let read = test;
    if (this.take('?')) {
      const yes = this.formula();
      this.expect(':');
      const no = this.formula();
      read = scope => (test(scope) ? yes(scope) : no(scope));
    }
    this.depth--;
    return read;
  }

  private either(): Formula {
    let left = this.both();
    while (this.take('||')) {
      const a = left;
      const b = this.both();
      left = scope => Boolean(a(scope)) || Boolean(b(scope));
    }
    return left;
  }

  private both(): Formula {
    let left = this.binary(0);
    while (this.take('&&')) {
      const a = left;
      const b = this.binary(0);
      left = scope => Boolean(a(scope)) && Boolean(b(scope));
    }
    return left;
  }

  private binary(level: number): Formula {
    const operators = BINARY[level];
    if (!operators) return this.unary();
    let left = this.binary(level + 1);
    for (;;) {
      const token = this.tokens[this.at];
      const apply = token?.k === 'op' && Object.hasOwn(operators, token.v) ? operators[token.v] : undefined;
      if (!apply) return left;
      this.at++;
      const a = left;
      const b = this.binary(level + 1);
      left = scope => apply(a(scope), b(scope));
    }
  }

  private unary(): Formula {
    if (++this.depth > MAX_DEPTH) this.fail();
    let read: Formula;
    if (this.take('-')) {
      const value = this.unary();
      read = scope => -number(value(scope));
    } else if (this.take('!')) {
      const value = this.unary();
      read = scope => !value(scope);
    } else {
      const base = this.value();
      if (this.take('**')) {
        const power = this.unary();
        read = scope => number(number(base(scope)) ** number(power(scope)));
      } else read = base;
    }
    this.depth--;
    return read;
  }

  private value(): Formula {
    const token = this.tokens[this.at++];
    if (!token) this.fail();
    if (token.k === 'num' || token.k === 'str') return () => token.v;
    if (token.k === 'op') {
      if (token.v !== '(') this.fail();
      const inside = this.formula();
      this.expect(')');
      return inside;
    }
    if (token.v === 'true' || token.v === 'false') return () => token.v === 'true';
    if (this.take('(')) {
      if (!Object.hasOwn(FUNCTIONS, token.v)) this.fail();
      const call = FUNCTIONS[token.v]!;
      const args: Formula[] = [];
      while (!this.take(')')) {
        if (args.length > 0) this.expect(',');
        args.push(this.formula());
        if (args.length > 20) this.fail();
      }
      return (scope) => {
        const result = call(args.map(arg => arg(scope)), scope);
        return typeof result === 'number' ? number(result) : result;
      };
    }
    if (token.v === 'PI') return () => Math.PI;
    if (!NAME.test(token.v)) this.fail();
    this.names.add(token.v);
    return scope => (Object.hasOwn(scope, token.v) ? scope[token.v]! : 0);
  }
}

export interface ReadFormula { read: Formula; names: Set<string> }

/** Reads one formula. Throws a `FormulaError` that holds what was not understood. */
export function readFormula(text: string): ReadFormula {
  const reader = new Reader(tokenize(text), text);
  const read = reader.formula();
  if (!reader.done) reader.fail();
  return { read, names: reader.names };
}

/** Reads `name = formula; name = formula` (or with `:`), in order. */
export function readList(text: string, sign: '=' | ':'): Array<ReadFormula & { name: string }> {
  const tokens = tokenize(text);
  const reader = new Reader(tokens, text);
  const list: Array<ReadFormula & { name: string }> = [];
  while (!reader.done) {
    const name = reader.name();
    reader.expect(sign);
    const before = new Set(reader.names);
    reader.names.clear();
    const read = reader.formula();
    list.push({ name, read, names: new Set(reader.names) });
    for (const known of before) reader.names.add(known);
    if (!reader.take(';') && !reader.done) reader.fail();
  }
  return list;
}
