// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { readFormula, readList } from '~/lib/slides/expression';
import { checkSlide, cssProblem, readMarkup, type Slide, slidesOk, slideTexts, stepCount, usedSlides, writeMarkup } from '~/lib/slides/format';
import { cleanCss, importPages, slidesToPage } from '~/lib/slides/import';

const one = (html: string, images?: Map<string, string>) => importPages([{ name: 'page.html', text: html }], images);

describe('formulas', () => {
  const value = (text: string, scope = {}) => readFormula(text).read(scope);

  it('computes, compares and writes', () => {
    expect(value('5 / R * 1000', { R: 250 })).toBe(20);
    expect(value('2 + 3 * 2 ** 2')).toBe(14);
    expect(value('-2 ** 2')).toBe(-4);
    expect(value('mode == \'serie\' ? 1 : 2', { mode: 'serie' })).toBe(1);
    expect(value('fmt(12.345, 1) + \' mA\'', { lang: 'fr' })).toBe('12,3 mA');
    expect(value('!on && I > 20', { on: false, I: 21 })).toBe(true);
    expect(value('map(5, 0, 10, 100, 200)')).toBe(150);
    expect(value('pick(1, \'a\', \'b\')')).toBe('b');
  });

  it('gives a number whatever happens', () => {
    expect(value('5 / 0')).toBe(0);
    expect(value('unknown + 1')).toBe(1);
    expect(value('10 ** 999')).toBe(0);
  });

  it('refuses what is not a formula', () => {
    for (const text of ['alert(1)', 'a.b', 'a = 1', '(1', '1 1', 'constructor(1)', '`x`', '[1]', '('.repeat(200)]) expect(() => readFormula(text), text).toThrow();
    // A name is only looked for among the settings.
    expect(value('constructor')).toBe(0);
  });

  it('reads lists', () => {
    expect(readList('a = 1; b = a + 1;', '=').map(({ name }) => name)).toEqual(['a', 'b']);
    expect(readList('stroke-width: 2; opacity: x', ':').map(({ name }) => name)).toEqual(['stroke-width', 'opacity']);
    expect(() => readList('a = ', '=')).toThrow();
  });
});

describe('import', () => {
  it('takes a page as one slide, or one per section', () => {
    expect(one('<h1>Bonjour</h1><p>Texte').slides).toMatchObject([{ title: 'Bonjour', html: '<div class="kit"><h1>Bonjour</h1><p>Texte</p></div>' }]);
    const { slides, notices } = one('<title>Cours</title><style>h2{color:red}</style><section><h2>Un</h2></section><section data-title="Deux !"><p data-step="1">a<p data-step=3>b</section>');
    expect(notices).toEqual([]);
    expect(slides.map(slide => slide.title)).toEqual(['Un', 'Deux !']);
    expect(slides[0]!.css).toContain('h2{color:red}');
    expect(slides.map(stepCount)).toEqual([0, 3]);
  });

  it('leaves out what runs, loads or sends, and says so', () => {
    const { slides, notices } = one(`
      <link rel="stylesheet" href="https://cdn.example/x.css"><script src="https://x.example/a.js"></script>
      <style>@import url(https://x.example/a.css);@font-face{font-family:Mine;src:url(https://x.example/f.woff2)} p{background:url(//x.example/p.png);color:red}</style>
      <h1 onclick="alert(1)">T</h1><p style="background:url('http://x.example/i.png');color:blue">x <a href="https://x.example">lien</a></p>
      <img src="https://x.example/i.png" onerror="alert(1)"><iframe src="https://x.example"></iframe>
      <form action="https://x.example"><input name="password"><input type="range" name="R" min="1" max="9"></form>
      <svg><script>alert(1)</script><a xlink:href="javascript:alert(1)"><circle r="5" onload="alert(1)"/></a><foreignObject><p>x</p></foreignObject><use href="https://x.example/s.svg#a"/><animate attributeName="href" to="javascript:alert(1)"/></svg>
      <math><mtext><style><img src=x onerror=alert(1)></style></mtext></math>`);
    const [slide] = slides;
    const all = slide!.html + slide!.css;
    expect(all).not.toMatch(/script|onclick|onerror|onload|x\.example|iframe|password|form|foreignObject|animate|@import|@font-face|<a/i);
    expect(slide!.html).toContain('lien');
    expect(slide!.html).toContain('<circle r="5">');
    expect(slide!.html).toContain('type="range"');
    expect(slide!.css).toContain('color:red');
    expect(notices.map(notice => notice.kind).sort()).toEqual(['animation', 'external', 'font', 'form', 'link', 'media', 'script']);
    expect(checkSlide(slide!.id, slide)).toEqual(slide);
  });

  it('draws the style for the canvas', () => {
    expect(cleanCss('html, body{margin:0;width:100vw;height:50vh} body > h1{font-size:2rem}/* } */ a::before{content:"}/*"}')).toBe(
      '.slide, .slide{margin:0;width:1280px;height:360px}\n.slide > h1{font-size:32px}\na::before{content:"}/*"}\n');
    expect(cleanCss('@media (max-width: 800px){p{color:red}}@media (min-width: 800px){p{color:blue}}@media print{p{color:green}}')).toBe('p{color:blue}\n');
    expect(cleanCss('p{background:url(data:image/png;base64,AAAA);color:red}')).toContain('url(data:image/png;base64,AAAA);color:red');
    expect(cleanCss('.gauge{width:calc(100% - 1.5rem)}')).toBe('.gauge{width:calc(100% - 24px)}\n');
  });

  it('puts the given images in the page', () => {
    const picture = 'data:image/png;base64,AAAA';
    const { slides, notices } = one('<h1>A</h1><img src="img/Schema%201.png" alt="Le schéma"><img src="other.png">', new Map([['schema 1.png', picture]]));
    expect(slides[0]!.html).toContain(`<img src="${picture}" alt="Le schéma">`);
    expect(notices).toEqual([{ kind: 'external', count: 1, names: ['other.png'] }]);
  });

  it('says which formula is not understood', () => {
    const { slides, notices } = one('<p data-text="fmt(5 / R, 1)">x</p><p data-text="fmt(5 /, 1)">y</p>');
    expect(notices).toEqual([{ kind: 'formula', count: 1, names: ['fmt(5 /, 1)'] }]);
    expect(slides[0]!.html).toContain('data-text="fmt(5 / R, 1)"');
  });

  it('goes out as a page and comes back the same', () => {
    const { slides } = one('<style>body{color:red}</style><section class="a"><h2>Un &amp; deux</h2></section><section><p title="&quot;">x < y</p></section>');
    expect(importPages([{ name: 'x.html', text: slidesToPage(slides, 'Cours') }]).slides).toEqual(slides);
    const plain = one('<h1>Seul</h1>').slides;
    expect(importPages([{ name: 'x.html', text: slidesToPage(plain, 'Cours') }]).slides).toHaveLength(1);
  });
});

describe('what the server accepts', () => {
  const slide = one('<section><h2>Un</h2><svg viewBox="0 0 10 10"><linearGradient id="g"></linearGradient><rect fill="url(#g)" width="5"/></svg><button data-set="on = !on">x</button></section>').slides[0]!;

  it('takes what the import writes, and nothing written otherwise', () => {
    expect(readMarkup(slide.html)).not.toBeNull();
    expect(writeMarkup(readMarkup(slide.html)!)).toBe(slide.html);
    for (const html of [
      '<script>alert(1)</script>', '<p onclick="x">a</p>', '<p>a', 'a</p>', '<P>a</P>', '<p class=a>a</p>', '<img src="x">', '<img src="data:text/html,x">', '<!-- a -->',
      '<a href="#">a</a>', '<input type="text">', '<input name="R">', '<svg><foreignObject></foreignObject></svg>', '<svg><p>a</p></svg>', '<style>p{}</style>', '<p>&#60;</p>',
      '<svg><use href="//x.example#a"></use></svg>', '<p style="background:url(//x.example)">a</p>', '<p style="background:\\75rl(//x.example)">a</p>', '<rect></rect>', '<p id="a" id="b">a</p>', '<iframe></iframe>',
    ]) expect(readMarkup(html), html).toBeNull();
  });

  it('refuses a style that names an address', () => {
    for (const css of ['@import "x"', 'p{background:url(x.png)}', 'p{background:URL( "//x" )}', 'p{background:u\\72l(//x)}', 'p{background:image-set("x" 1x)}', 'p{background:image-set(url(data:image/png,x) 1x, "//x" 2x)}', '</style><p>', ':host{position:fixed}', '@font-face{src:url(data:font/woff2,x)}']) expect(cssProblem(css), css).not.toBeNull();
    expect(cssProblem('p{fill:url(#g);background:url("data:image/svg+xml,x")}')).toBeNull();
  });

  it('counts and weighs the slides', () => {
    expect(slidesOk(undefined)).toBe(true);
    expect(slidesOk({ [slide.id]: slide })).toBe(true);
    expect(slidesOk({ __proto__x: slide })).toBe(false);
    expect(slidesOk([slide])).toBe(false);
    expect(slidesOk(Object.fromEntries(Array.from({ length: 61 }, (_, i) => [`s1000${i}`, slide])))).toBe(false);
    expect(slidesOk({ [slide.id]: { ...slide, html: `<p>${'a'.repeat(600_000)}</p>` } })).toBe(false);
  });

  it('gives the texts, and only the slides that are used', () => {
    const slides: Record<string, Slide> = { [slide.id]: slide, sother: { ...slide, id: 'sother' } };
    expect(slideTexts({ [slide.id]: slide })).toEqual(expect.arrayContaining(['Un', 'x', 'on = !on']));
    expect(Object.keys(usedSlides(slides, [{ a: 'ui:desk', p: { slide: { id: slide.id, step: 0, large: true } } }])!)).toEqual([slide.id]);
    expect(usedSlides(slides, [])).toBeUndefined();
  });
});
