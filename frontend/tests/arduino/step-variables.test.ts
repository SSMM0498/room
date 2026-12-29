import { describe, expect, it } from 'vitest';
import { debugOk, traceOk } from '~/lib/arduino/sim/debug';
import { lineOf, walk } from './step-walk';

/** What the variables of a program run line by line are said to hold, for everything a learner may write. */

/** Runs `body` in setup() up to its end, with these declarations before it. */
async function after(globals: string, body: string) {
  const code = `${globals}\nvoid setup() {\n${body}\n  asm("nop"); // end\n}\nvoid loop() {\n}\n`;
  const at = (await walk(code)).to(lineOf(code, '// end'));
  expect(debugOk(at.debug)).toBe(true);
  expect(traceOk({ vars: at.vars }, false)).toBe(true);
  return at;
}

describe('numbers', () => {
  it('1. reads signed whole numbers of every size, at both ends', async () => {
    const at = await after('int8_t a; int b; long c; long long d;', 'a = -128; b = -32768; c = -2147483648; d = -9000000000LL;');
    expect(['a', 'b', 'c', 'd'].map(name => at.value(name))).toEqual(['-128', '-32768', '-2147483648', '-9000000000']);
  });
  it('2. reads unsigned ones to their maximum', async () => {
    const at = await after('byte a; unsigned int b; unsigned long c; uint64_t d;', 'a = 255; b = 65535; c = 4294967295; d = 18000000000000000000ULL;');
    expect(['a', 'b', 'c', 'd'].map(name => at.value(name))).toEqual(['255', '65535', '4294967295', '18000000000000000000']);
  });
  it('3. shows an int that goes over its limit', async () => {
    expect((await after('int a = 32767;', 'a++;')).value('a')).toBe('-32768');
  });
  it('4. names the types as they were written', async () => {
    const at = await after('byte a; word b; uint8_t c; unsigned long d; boolean e; short f; char g; volatile int h;', 'a = 1; b = 1; c = 1; d = 1; e = 1; f = 1; g = 1; h = 1;');
    expect(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map(name => at.find(name)?.t)).toEqual(['byte', 'word', 'uint8_t', 'unsigned long', 'boolean', 'short', 'char', 'int']);
  });
  it('5. writes decimal numbers without the noise of the machine', async () => {
    const at = await after('float a, b, c, d; double e;', 'a = 0.1; a += 0.2; b = -3.5; c = 1.5e20; d = 0.000012; e = 2.0 / 3;');
    expect(['a', 'b', 'c', 'd', 'e'].map(name => at.value(name))).toEqual(['0.3', '-3.5', '150000000000000000000', '0.000012', '0.6666667']);
  });
  it('6. survives a division by zero and a square root of a negative number', async () => {
    const at = await after('float zero = 0; float a, b, c;', 'a = 1 / zero; b = -1 / zero; c = sqrt(-1 + zero);');
    expect(['a', 'b', 'c'].map(name => at.value(name))).toEqual(['Infinity', '-Infinity', 'NaN']);
  });
  it('7. reads true and false', async () => {
    const at = await after('bool a, b; int n = 5;', 'a = n > 3; b = n > 3 && n < 5;');
    expect([at.value('a'), at.value('b')]).toEqual(['true', 'false']);
  });
  it('8. names the values of an enum, and gives the number of one without a name', async () => {
    const at = await after('enum Feu { ROUGE, ORANGE = 5, VERT }; enum class Mode : byte { ARRET, MARCHE }; Feu a, b; Mode c;', 'a = VERT; b = (Feu)3; c = Mode::MARCHE;');
    expect([at.value('a'), at.value('b'), at.value('c'), at.find('a')!.t]).toEqual(['VERT', '3', 'MARCHE', 'Feu']);
  });
});

describe('text', () => {
  it('9. shows characters, those that cannot be seen included', async () => {
    const at = await after('char a, b, c, d, e;', 'a = \'z\'; b = \'\\n\'; c = 0; d = (char)200; e = \'\\\'\';');
    expect(['a', 'b', 'c', 'd', 'e'].map(name => at.value(name))).toEqual(['\'z\'', '\'\\n\'', '\'\\0\'', '-56', '\'\\\'\'']);
  });
  it('10. shows an array of characters as a text, up to its end', async () => {
    const at = await after('char mot[10] = "salut";', 'mot[2] = \'N\'; mot[4] = 0;');
    expect(at.value('mot')).toBe('"saNu"');
    expect(at.find('mot')!.t).toBe('char[10]');
  });
  it('11. follows a char * that moves, and one that points nowhere', async () => {
    const at = await after('const char *a = "bonjour"; char *b = 0;', 'a = a + 3;');
    expect([at.value('a'), at.value('b')]).toEqual(['"jour"', '""']);
  });
  it('12. follows a String that is built', async () => {
    const at = await after('String s = "LED ";', 's += 13; s += \'!\';');
    expect(at.value('s')).toBe('"LED 13!"');
  });
  it('13. says that a long text is cut', async () => {
    const at = await after('String s;', 'for (int i = 0; i < 30; i++) {\n    s += "abcd";\n  }');
    expect(String(at.value('s'))).toMatch(/^"(abcd){19,20}…"$/);
  });
  it('14. keeps accents and new lines readable', async () => {
    const at = await after('String s = "";', 's = "été\\n→ fin";');
    expect(at.value('s')).toBe('"été\\n→ fin"');
  });
  it('15. shows an empty String, and an array of String cell by cell', async () => {
    const at = await after('String vide; String mots[3] = {"a", "bc", ""};', 'mots[2] = "def";');
    expect(at.value('vide')).toBe('""');
    expect(at.value('mots')).toEqual(['"a"', '"bc"', '"def"']);
  });
});

describe('arrays and objects', () => {
  it('16. shows a table of two dimensions, line by line', async () => {
    const at = await after('int t[2][3] = {{1, 2, 3}, {4, 5, 6}};', 't[1][2] = -9;');
    expect(at.value('t')).toEqual(['{1, 2, 3}', '{4, 5, -9}']);
    expect(at.find('t')!.t).toBe('int[2][3]');
  });
  it('17. shows the start of a very large array, and still accepts it in a recording', async () => {
    const at = await after('byte t[700];', 't[0] = 7; t[255] = 8; t[699] = 9;');
    const cells = at.value('t') as string[];
    expect(cells.length).toBe(256);
    expect([cells[0], cells[255]]).toEqual(['7', '8']);
    expect(at.find('t')!.t).toBe('byte[700]');
  });
  it('18. shows the fields of a struct by their name, one inside another too', async () => {
    const at = await after('struct Point { int x; int y; }; struct Forme { Point centre; float rayon; char nom[4]; }; Forme f;', 'f.centre.x = 3; f.centre.y = -4; f.rayon = 1.5; f.nom[0] = \'O\';');
    expect(at.find('f')).toMatchObject({ t: 'Forme', f: ['centre', 'rayon', 'nom'], v: ['{3, -4}', '1.5', '"O"'] });
  });
  it('19. shows an array of structs', async () => {
    const at = await after('struct Note { int hz; byte duree; }; Note air[2] = {{440, 4}, {494, 8}};', 'air[1].hz = 523;');
    expect(at.value('air')).toEqual(['{440, 4}', '{523, 8}']);
  });
  it('20. shows an object of a class of the sketch, and not one of a library', async () => {
    const at = await after('#include <Servo.h>\nclass Compteur {\n  public: void plus() { n++; }\n  private: int n = 4;\n};\nCompteur c; Servo moteur;', 'c.plus();');
    expect(at.find('c')).toMatchObject({ f: ['n'], v: ['5'] });
    expect(at.names).not.toContain('moteur');
  });
  it('21. gives a struct without a name a type one can read', async () => {
    const at = await after('struct { int a; int b; } s;', 's.a = 1;');
    expect(at.find('s')!.t).toBe('struct');
  });
  it('22. accepts deep tables in a recording', async () => {
    const at = await after('byte cube[2][16][32];', 'cube[1][15][31] = 200;');
    expect((at.value('cube') as string[]).length).toBe(2);
    expect((at.value('cube') as string[]).every(cell => cell.length <= 1000)).toBe(true);
  });
  it('23. leaves out the constants and what is in the memory of the program', async () => {
    const at = await after('const int BROCHE = 9; const int t[] PROGMEM = {1, 2}; #define X 3\nint v = 0;'.replace('; #define', ';\n#define'), 'v = BROCHE + X + pgm_read_word(&t[1]);');
    expect(at.names).toEqual(['v']);
    expect(at.value('v')).toBe('14');
  });
});

describe('the variables of a function', () => {
  it('24. shows what a reference refers to', async () => {
    const code = 'int x = 1, y = 2;\nvoid echanger(int &a, int &b) {\n  int t = a;\n  a = b;\n  b = t;\n}\nvoid setup() {\n  echanger(x, y);\n}\nvoid loop() {}\n';
    const at = (await walk(code)).to(3);
    expect([at.value('a'), at.value('b')]).toEqual(['1', '2']);
    at.to(5);
    expect([at.value('a'), at.value('t'), at.value('x')]).toEqual(['2', '1', '2']);
  });
  it('25. says which array a function was given', async () => {
    const code = 'int notes[3] = {4, 5, 6};\nint somme(int liste[], int n) {\n  int s = 0;\n  for (int i = 0; i < n; i++) {\n    s += liste[i];\n  }\n  return s;\n}\nvoid setup() {\n  somme(notes, 3);\n}\nvoid loop() {}\n';
    const at = (await walk(code)).to(7);
    expect(at.value('liste')).toBe('→ notes');
    expect([at.value('n'), at.value('s')]).toEqual(['3', '15']);
  });
  it('26. shows a constant worked out in a function', async () => {
    const code = 'void setup() {\n  const int lu = analogRead(0) + 3;\n  const long double_ = lu * 2;\n  asm("nop");\n}\nvoid loop() {}\n';
    const at = (await walk(code)).to(4);
    expect(at.value('double_')).toBe(String(Number(at.value('lu')) * 2));
  });
  it('27. keeps a static variable from one call to the next', async () => {
    const code = 'void compter() {\n  static int n = 10;\n  n++;\n}\nvoid setup() {}\nvoid loop() {\n  compter();\n}\n';
    const at = (await walk(code)).to(4);
    expect(at.value('n')).toBe('11');
    expect(at.to(4).value('n')).toBe('12');
  });
  it('28. does not show a variable before the line that declares it, even without a value', async () => {
    const code = 'void setup() {\n  int a = 1;\n  a++;\n  int b;\n  int t[3];\n  b = a;\n  t[0] = b;\n  t[1] = 0;\n}\nvoid loop() {}\n';
    const at = (await walk(code)).to(2);
    expect(at.names).toEqual([]);
    expect(at.to(3).names).toEqual(['a']);
    expect(at.to(7).value('b')).toBe('2');
    expect((at.to(8).value('t') as string[])[0]).toBe('2');
  });
  it('29. tells apart a global variable and a local one of the same name', async () => {
    const code = 'int n = 5;\nvoid setup() {\n  int n = 8;\n  {\n    int n = 9;\n    n++;\n  }\n  n++; ::n += 0;\n}\nvoid loop() {}\n';
    const at = (await walk(code)).to(6);
    const all = () => Object.values(at.vars).filter(one => one.n === 'n').map(one => one.v).sort();
    expect(all()).toEqual(['5', '8', '9']);
    expect(at.to(9).value('n')).toBe('9');
    expect(all()).toEqual(['5', '9']);
  });
  it('30. shows each call of a recursive function with its own values', async () => {
    const code = 'long r = 0;\nlong fact(int n) {\n  if (n <= 1) {\n    return 1;\n  }\n  long avant = fact(n - 1);\n  return n * avant;\n}\nvoid setup() {\n  r = fact(4);\n}\nvoid loop() {}\n';
    const at = await walk(code);
    const seen = [4, 3, 2, 1].map(() => at.to(3).value('n'));
    expect(seen).toEqual(['4', '3', '2', '1']);
    expect([2, 3, 4].map(() => at.to(7) && [at.value('n'), at.value('avant')])).toEqual([['2', '1'], ['3', '2'], ['4', '6']]);
    at.to(lineOf(code, 'loop'));
    expect(at.value('r')).toBe('24');
  });
  it('31. reads a function that has more variables than one instruction can reach', async () => {
    const code = 'int total = 0;\nvoid setup() {\n  int grand[60];\n  int fin = 42;\n  for (int i = 0; i < 60; i++) {\n    grand[i] = i;\n  }\n  total = grand[59] + fin;\n}\nvoid loop() {}\n';
    const at = (await walk(code)).to(8);
    expect(at.value('fin')).toBe('42');
    expect((at.value('grand') as string[])[59]).toBe('59');
    expect(at.to(9).value('total')).toBe('101');
  });
  it('32. gives the variable of a block its new value at each turn', async () => {
    const code = 'int s = 0;\nvoid setup() {\n  for (int i = 0; i < 3; i++) {\n    int carre = i * i;\n    s += carre;\n  }\n}\nvoid loop() {}\n';
    const at = await walk(code);
    expect([0, 1, 2].map(() => at.to(5).value('carre'))).toEqual(['0', '1', '4']);
    at.to(7);
    expect(at.names).toEqual(['s']);
  });
  it('33. shows the parameters of every kind', async () => {
    const code = 'void f(byte a, long b, float c, bool d, char e, String g) {\n  asm("nop");\n}\nvoid setup() {\n  f(200, -70000, 2.5, true, \'k\', "mot");\n}\nvoid loop() {}\n';
    const at = (await walk(code)).to(2);
    expect(['a', 'b', 'c', 'd', 'e', 'g'].map(name => at.value(name))).toEqual(['200', '-70000', '2.5', 'true', '\'k\'', '"mot"']);
  });
  it('34. shows the fields of the object a method works on', async () => {
    const code = 'class Pas {\n  public:\n  int n = 2;\n  void avance(int de) {\n    n += de;\n    n++;\n  }\n};\nPas p;\nvoid setup() {\n  p.avance(3);\n}\nvoid loop() {}\n';
    const at = (await walk(code)).to(6);
    expect(at.value('de')).toBe('3');
    expect(at.find('p')!.v).toEqual(['5']);
    expect(at.fn).toBe('avance');
  });
  it('35. still shows the small variables when there is too much to show', async () => {
    const at = await after('byte a[300]; byte b[300]; byte c[300]; int petit = 3; bool fini = false;', 'petit = 4; a[0] = b[0] = c[0] = 1;');
    expect(at.value('petit')).toBe('4');
    expect(at.names).toContain('fini');
    expect(at.value('a')).toHaveLength(256);
  });
  it('36. gives the variables in the order they are written', async () => {
    const at = await after('int zebre = 1;\nfloat abeille = 2;\nint tableau[2];\nbool ici;', 'int un = 1;\n  int deux = 2;\n  zebre = un + deux; abeille++; tableau[0]++; ici = true;');
    expect(at.names).toEqual(['un', 'deux', 'zebre', 'abeille', 'tableau', 'ici']);
  });
});
