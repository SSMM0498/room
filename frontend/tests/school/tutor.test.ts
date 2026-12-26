import { describe, expect, it, vi } from 'vitest';
import type { ArduinoMontage, ArduinoPart } from '~/types/arduino';
import { isQuestion, tutorParagraphs } from '../../app/utils/tutor';
import { ARDUINO_EXAMPLES, STARTER_MONTAGE } from '../../app/lib/arduino/examples';
import { circuitFacts, programPins } from '../../server/utils/tutor-facts';
import { demoAnswer, demoStream, type TutorContext } from '../../server/utils/tutor-demo';
import { runModel, serverEvents, type ModelRequest } from '../../server/utils/tutor-model';
import { readTutorRequest, tutorAction, tutorInput, tutorTools } from '../../server/utils/tutor';

/** A LED and its resistor on `pin`, with this program. */
function montage(pin: string, code: string, resistor = true): ArduinoMontage {
  const part = (id: string, type: ArduinoPart['type'], x: number, props = {}): ArduinoPart => ({ id, type, x, y: 40, rot: 0, props });
  const wire = (id: string, from: string, to: string) => ({ id, from, to, color: '#111', bends: [] as [number, number][] });
  return {
    format: 1,
    parts: [{ id: 'uno', type: 'arduino-uno', x: 0, y: 0, rot: 0 }, part('led1', 'led', 10, { color: 'red' }), ...(resistor ? [part('r1', 'resistor', 20, { ohms: 220 })] : [])],
    wires: resistor
      ? [wire('w1', `uno:${pin}`, 'r1:1'), wire('w2', 'r1:2', 'led1:A'), wire('w3', 'led1:C', 'uno:GND.1')]
      : [wire('w1', `uno:${pin}`, 'led1:A'), wire('w3', 'led1:C', 'uno:GND.1')],
    code: { mode: 'text', text: code },
  };
}
const BLINK = 'const int LED = 13;\nvoid setup() {\n  pinMode(LED, OUTPUT);\n}\nvoid loop() {\n  digitalWrite(LED, HIGH);\n}';

const contents: TutorContext['contents'] = [
  { ref: 'c1', type: 'course', title: 'Première LED', to: '/catalog/course/led' },
  { ref: 'ex-11-hcsr04', type: 'example', title: 'HC-SR04', to: '/arduino?example=ex-11-hcsr04' },
];
function context(bench: ArduinoMontage | null, extra: Partial<TutorContext> = {}): TutorContext {
  return {
    question: 'Pourquoi ça ne marche pas ?', level: 1, locale: 'fr', facts: bench && circuitFacts(bench), code: bench?.code.text.split('\n') ?? [],
    errors: [], checkpoint: null, contents, ...extra,
  };
}

describe('the search field', () => {
  it('tells a question from words to look for', () => {
    for (const text of ['Pourquoi ça ne marche pas', 'À quoi sert une résistance ?', 'Je veux fabriquer une alarme', 'how do servos work', 'led rouge qui clignote toute seule']) expect(isQuestion(text), text).toBe(true);
    for (const text of ['servo', 'capteur de distance', 'led', 'HC-SR04', 'whatsapp', '']) expect(isQuestion(text), text).toBe(false);
  });
  it('cuts an answer into text and code', () => {
    expect(tutorParagraphs('la même ?')[0]![0]!.text).toBe('la même\u00A0?');
    expect(tutorParagraphs('Mettez `13` ici.\n\nPuis <b>')).toEqual([
      [{ code: false, text: 'Mettez ' }, { code: true, text: '13' }, { code: false, text: ' ici.' }], [{ code: false, text: 'Puis <b>' }],
    ]);
  });
});

describe('the facts of a circuit', () => {
  it('reads the pins of a program through its constants, not in its comments', () => {
    const { pins, complete } = programPins('#define BUZZ 8\nint led = 9; // digitalWrite(3, 1)\n/* tone(4)\n*/ tone(BUZZ, 440);\nanalogWrite(led, 3);\nanalogRead(0);');
    expect(complete).toBe(true);
    expect(pins).toEqual([{ pin: '8', lines: [4], constant: 1 }, { pin: '9', lines: [5], constant: 2 }, { pin: 'A0', lines: [6] }]);
    expect(programPins('digitalWrite(pins[i], 1);').complete).toBe(false);
  });
  it('finds the wire on another pin than the program', () => {
    const facts = circuitFacts(montage('12', BLINK));
    expect(facts.unwired).toEqual([{ pin: '13', lines: [3, 6], constant: 1 }]);
    expect(facts.idle).toEqual([{ pin: '12', wires: ['w1'], parts: ['r1'] }]);
    expect(facts.bareLeds).toEqual([]);
  });
  it('finds a LED without a resistor', () => {
    expect(circuitFacts(montage('13', BLINK, false)).bareLeds).toEqual(['led1']);
  });
  it('has nothing to say against the examples', () => {
    for (const one of [STARTER_MONTAGE, ...ARDUINO_EXAMPLES.map(example => example.montage)]) {
      const facts = circuitFacts(one);
      expect([facts.bareLeds, facts.idle], one.code.text).toEqual([[], []]);
    }
  });
});

describe('a request', () => {
  const good = { question: 'Pourquoi ?', thread: 'abc', locale: 'fr' as const };
  it('is read field by field', () => {
    expect(readTutorRequest(good)).toMatchObject({ question: 'Pourquoi ?', level: 1, montage: null, checkpoint: null });
    expect(readTutorRequest({ ...good, explain: true })?.level).toBe(3);
    // The level is only chosen for more help on a question already asked.
    expect(readTutorRequest({ ...good, level: 3 })?.level).toBe(1);
    expect(readTutorRequest({ thread: 'abc', after: 'x', level: 2, locale: 'fr' })?.level).toBe(2);
  });
  it('is refused when it makes no sense', () => {
    for (const bad of [null, {}, { ...good, question: ' ' }, { ...good, question: 'x'.repeat(1001) }, { ...good, thread: 'a b' }, { ...good, after: 'x' }, { ...good, montage: { parts: 1 } }]) {
      expect(readTutorRequest(bad as never)).toBeNull();
    }
  });
});

describe('what the model may do', () => {
  const bench = montage('12', BLINK);
  const yes = async () => true;
  const fix = { ligne: 1, avant: 'const int LED = 13;', apres: 'const int LED = 12;' };
  it('depends on the level and the place', () => {
    const names = (level: 1 | 2 | 3, where: ArduinoMontage | null, blocks = false) => tutorTools(context(where, { level }), blocks).map(one => one.name);
    expect(names(3, null)).toEqual(['proposer_contenus']);
    expect(names(1, bench)).toEqual(['proposer_contenus']);
    expect(names(2, bench)).toEqual(['proposer_contenus', 'montrer']);
    expect(names(3, bench)).toEqual(['proposer_contenus', 'montrer', 'proposer_correction']);
    expect(names(3, bench, true)).toEqual(['proposer_contenus', 'montrer']);
  });
  it('only shows what exists', async () => {
    expect(await tutorAction('proposer_contenus', { ids: ['c1', 'c1', 'made-up'] }, context(null), null)).toEqual({ type: 'contents', contents: [contents[0]] });
    expect(await tutorAction('proposer_contenus', { ids: ['made-up'] }, context(null), null)).toBeNull();
    expect(await tutorAction('montrer', { elements: ['w1', 'nothing'], ligne: 99 }, context(bench, { level: 2 }), bench)).toEqual({ type: 'show', parts: [], wires: ['w1'] });
    expect(await tutorAction('montrer', { elements: ['w1'] }, context(bench), bench)).toBeNull();
  });
  it('corrects a line that is really there, when the result compiles', async () => {
    const at3 = context(bench, { level: 3 });
    expect(await tutorAction('proposer_correction', fix, at3, bench, yes)).toEqual({ type: 'fix', line: 1, before: fix.avant, after: fix.apres });
    const compiles = vi.fn(async () => false);
    expect(await tutorAction('proposer_correction', fix, at3, bench, compiles)).toBeNull();
    expect(compiles).toHaveBeenCalledWith(BLINK.replace('13', '12'));
    for (const bad of [{ ...fix, avant: 'other' }, { ...fix, ligne: 40 }, { ...fix, apres: 'a\nb' }, { ...fix, apres: 4 }]) expect(await tutorAction('proposer_correction', bad, at3, bench, yes)).toBeNull();
    expect(await tutorAction('proposer_correction', fix, context(bench, { level: 2 }), bench, yes)).toBeNull();
  });
  it('is told the facts, the program with its lines and what was said before', () => {
    const input = tutorInput(context(bench), [{ question: 'Avant ?', answer: 'Oui.' }]);
    expect(input.map(one => one.role)).toEqual(['system', 'user', 'assistant', 'user']);
    expect(input.at(-1).content).toContain('1| const int LED = 13;');
    expect(input.at(-1).content).toContain('Le programme utilise la broche 13 (ligne 3, 6), où rien n’est branché.');
  });
});

describe('the stream of the model', () => {
  const stream = (...pieces: string[]) => new ReadableStream<Uint8Array>({
    start(controller) {
      for (const piece of pieces) controller.enqueue(new TextEncoder().encode(piece));
      controller.close();
    },
  });
  const event = (value: object) => `event: x\ndata: ${JSON.stringify(value)}\n\n`;
  const call = event({ type: 'response.output_item.done', item: { type: 'function_call', call_id: 'k', name: 'montrer', arguments: '{"elements":["w1"]}' } });
  const end = event({ type: 'response.completed' });
  const listen = () => {
    const heard = { text: '', calls: [] as string[] };
    return { heard, on: { text: (delta: string) => { heard.text += delta; }, call: async (name: string) => { heard.calls.push(name); } } };
  };

  it('is read whatever the way it is cut', async () => {
    const whole = event({ n: 'é' }) + 'data: {"n":2}\r\n\r\ndata: [DONE]\n\n';
    const bytes = new TextEncoder().encode(whole);
    const single = new ReadableStream<Uint8Array>({ start(controller) { for (const byte of bytes) controller.enqueue(Uint8Array.of(byte)); controller.close(); } });
    const read = [];
    for await (const one of serverEvents(single)) read.push(one.n);
    expect(read).toEqual(['é', 2]);
  });
  it('gives the text and the calls', async () => {
    const { heard, on } = listen();
    expect(await runModel(async () => stream(event({ type: 'response.output_text.delta', delta: 'Bon' }), call + end), { input: [], tools: [] }, on)).toBe(true);
    expect(heard).toEqual({ text: 'Bon', calls: ['montrer'] });
  });
  it('asks for the sentence when the model only called its tools', async () => {
    const { heard, on } = listen();
    const asked: ModelRequest[] = [];
    const answers = [call + end, event({ type: 'response.output_text.delta', delta: 'Voilà' }) + end];
    expect(await runModel(async (request) => { asked.push(request); return stream(answers[asked.length - 1]!); }, { input: [{ role: 'user', content: 'x' }], tools: tutorTools(context(null), false) }, on)).toBe(true);
    expect(heard).toEqual({ text: 'Voilà', calls: ['montrer'] });
    expect(asked[1]!.input).toHaveLength(3);
    expect(asked[1]!.tools).toEqual([]);
  });
  it('says when the answer was cut', async () => {
    expect(await runModel(async () => stream(event({ type: 'response.output_text.delta', delta: 'Bon' })), { input: [], tools: [] }, listen().on)).toBe(false);
  });
});

describe('the tutor of the demonstrations', () => {
  const names = (value: TutorContext) => demoAnswer(value).calls.map(one => one.name);
  it('guides in three steps, down to a correction that is accepted', async () => {
    const bench = montage('12', BLINK);
    expect(names(context(bench))).toEqual([]);
    expect(names(context(bench, { level: 2 }))).toEqual(['montrer']);
    const last = context(bench, { level: 3 });
    const [, fix] = demoAnswer(last).calls;
    expect(await tutorAction(fix!.name, fix!.arguments, last, bench, async () => true)).toMatchObject({ line: 1, after: 'const int LED = 12;' });
  });
  it('corrects a call when the pin has no constant', () => {
    const bench = montage('12', 'void setup() {\n  pinMode(13, OUTPUT);\n}\nvoid loop() {}');
    expect(demoAnswer(context(bench, { level: 3 })).calls[1]!.arguments).toMatchObject({ ligne: 2, apres: '  pinMode(12, OUTPUT);' });
  });
  it('puts the semicolon at the end of the right line', () => {
    const bench = montage('13', 'void loop() {\n  digitalWrite(13, HIGH) // on\n  delay(500);\n}');
    const errors = [{ line: 3, code: 'missing-semicolon', message: 'Il manque un ;' }];
    expect(demoAnswer(context(bench, { level: 3, errors, question: 'Expliquez cette erreur' })).calls[1]!.arguments).toMatchObject({ ligne: 2, apres: '  digitalWrite(13, HIGH); // on' });
  });
  it('explains a LED without a resistor', () => {
    expect(demoAnswer(context(montage('13', BLINK, false), { level: 3, question: 'Expliquez cet avertissement' })).text).toContain('220 Ω');
  });
  it('helps with a blink at a checkpoint', () => {
    const bench = montage('13', 'void loop() {\n  digitalWrite(13, HIGH);\n  delay(100);\n  digitalWrite(13, LOW);\n  delay(100);\n}');
    const checkpoint = { title: 'Clignoter', instruction: 'La LED clignote une fois par seconde.', missing: ['La LED clignote trop vite.'] };
    const at = (level: 1 | 2 | 3) => demoAnswer(context(bench, { level, checkpoint, question: 'Aidez-moi pour cette étape' }));
    expect(at(1).text).toContain('trop vite');
    expect(at(3).calls[1]!.arguments).toMatchObject({ ligne: 3, apres: '  delay(500);' });
  });
  it('answers questions in both languages and offers what exists', () => {
    expect(demoAnswer(context(null, { question: 'Je veux fabriquer une alarme de recul' })).calls[0]!.arguments).toEqual({ ids: ['ex-11-hcsr04', 'c1'] });
    expect(demoAnswer(context(null, { question: 'What is a resistor for?', locale: 'en' })).text).toContain('limits the current');
    expect(demoAnswer(context(null, { question: 'Écris ma dissertation d’histoire' })).text).toContain('seulement d’électronique');
  });
  it('is streamed like the real model', async () => {
    const answer = demoAnswer(context(null, { question: 'servo ?' }));
    let text = '';
    expect(await runModel(async () => demoStream(answer, { first: 0, word: 0 }), { input: [], tools: [] }, { text: (delta) => { text += delta; }, call: async () => {} })).toBe(true);
    expect(text).toBe(answer.text);
  });
});
