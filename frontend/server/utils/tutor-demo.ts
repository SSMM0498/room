import type { TutorCheckpoint, TutorContent, TutorLevel } from '#shared/types/tutor';
import type { CircuitFacts } from './tutor-facts';

/**
 * The tutor of the demonstrations (`TUTOR_DEMO`): answers written in advance,
 * sent in the format of the real model so that everything else is the real
 * thing. It reads the circuit and the program of the learner, but only knows
 * the situations below. The pages say that it is a demonstration.
 */

export interface TutorContext {
  question: string;
  level: TutorLevel;
  locale: 'fr' | 'en';
  facts: CircuitFacts | null;
  /** Lines of the program; empty outside the workshop. */
  code: string[];
  errors: Array<{ line: number; code: string; message: string }>;
  checkpoint: TutorCheckpoint | null;
  contents: TutorContent[];
}

export interface DemoAnswer { text: string; calls: Array<{ name: string; arguments: Record<string, unknown> }> }

const plain = (text: string) => text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/’/g, '\'');

export function demoAnswer(context: TutorContext): DemoAnswer {
  const { level, facts, code, errors, checkpoint, contents } = context;
  const say = (fr: string, en: string) => (context.locale === 'fr' ? fr : en);
  const question = plain(context.question);
  const show = (elements: string[], line?: number) => ({ name: 'montrer', arguments: { elements, ...(line ? { ligne: line } : {}) } });
  const fix = (line: number, after: string) => ({ name: 'proposer_correction', arguments: { ligne: line, avant: code[line - 1], apres: after } });
  /** What the catalog really has, the wanted examples first. */
  const offer = (...examples: string[]) => {
    const refs = [...examples, ...contents.filter(one => one.type !== 'example').map(one => one.ref)].filter(ref => contents.some(one => one.ref === ref));
    return refs.length ? [{ name: 'proposer_contenus', arguments: { ids: refs.slice(0, 3) } }] : [];
  };

  if (/dissertation|histoire|poeme|recette|essay|history|poem|recipe|homework/.test(question)) {
    return { text: say(
      'Là, je ne peux pas vous aider : je m’occupe seulement d’électronique et de programmation.\n\nAvez-vous un montage en tête, ou une notion à éclaircir ?',
      'I cannot help with that: I only deal with electronics and programming.\n\nDo you have a circuit in mind, or a notion to clear up?',
    ), calls: [] };
  }

  // --- In the workshop: what is wrong is read from the circuit and the program.
  if (facts) {
    const error = errors[0];
    if (error && /erreur|error|marche pas|compile|work|pourquoi|why/.test(question)) {
      if (error.code === 'missing-semicolon') {
        // The compiler notices it on the next line.
        let line = error.line;
        const unfinished = (text = '') => /\S/.test(text) && !/[;{}]\s*$/.test(text.replace(/\/\/.*/, '')) && !/^\s*(#|\/\/)/.test(text);
        if (!unfinished(code[line - 1])) do line--; while (line > 1 && !/\S/.test(code[line - 1] ?? ''));
        else if (line > 1 && unfinished(code[line - 2])) line--;
        const where = say(
          line === error.line ? 'Chaque instruction se termine par ce signe : c’est lui qui dit au compilateur où elle s’arrête.' : `L’erreur s’affiche ligne ${error.line}, car c’est en lisant la suite que le compilateur s’en aperçoit. Quand une ligne semble correcte, regardez celle d’avant.`,
          line === error.line ? 'Every statement ends with this sign: it tells the compiler where to stop.' : `The error is shown on line ${error.line}, because the compiler only notices when it reads on. When a line looks right, look at the one before.`,
        );
        return {
          text: say(`Il manque un \`;\` à la fin de la ligne ${line}.\n\n${where}`, `A \`;\` is missing at the end of line ${line}.\n\n${where}`),
          calls: [show([], line), ...(level === 3 ? [fix(line, (code[line - 1] ?? '').replace(/(\s*(?:\/\/.*)?)$/, ';$1'))] : [])],
        };
      }
      return { text: say(
        `Le programme ne compile pas encore. ${error.message}\n\nCorrigez d’abord cette ligne : les erreurs suivantes disparaissent souvent avec elle.`,
        `The program does not compile yet. ${error.message}\n\nFix this line first: the next errors often go away with it.`,
      ), calls: [show([], error.line)] };
    }

    const bare = facts.bareLeds[0];
    if (bare && /avertissement|resistance|resistor|grill|danger|warning|burn|marche pas|work|pourquoi|why/.test(question)) {
      return { text: say(
        `La LED \`${bare}\` est reliée directement à la carte. Rien ne limite le courant : sur une vraie carte, la LED et la broche peuvent griller.\n\nAjoutez une résistance de \`220 Ω\` sur ce fil. Le courant descend alors vers 14 mA, ce qui est sans danger.`,
        `The LED \`${bare}\` is wired straight to the board. Nothing limits the current: on a real board, the LED and the pin may burn out.\n\nAdd a \`220 Ω\` resistor on this wire. The current then drops to about 14 mA, which is safe.`,
      ), calls: [show([bare]), ...offer('ex-02-pwm-led')] };
    }

    const [wanted] = facts.unwired;
    const [wired] = facts.idle;
    if (wanted && wired && /marche pas|allume pas|rien|pourquoi|probleme|work|light|why|wrong|nothing/.test(question)) {
      const line = wanted.constant ?? wanted.lines[0]!;
      if (level === 1) {
        return { text: say(
          'Je ne vois pas d’erreur dans l’écriture du programme. Regardez la broche où votre composant est branché, puis celle que votre programme utilise : est-ce la même ?',
          'I see no mistake in how the program is written. Look at the pin your component is wired to, then at the one your program uses: are they the same?',
        ), calls: [] };
      }
      if (level === 2) {
        return { text: say(
          `Le fil arrive sur la broche \`${wired.pin}\`, mais votre programme utilise la broche \`${wanted.pin}\`. Laquelle des deux voulez-vous garder ?`,
          `The wire goes to pin \`${wired.pin}\`, but your program uses pin \`${wanted.pin}\`. Which of the two do you want to keep?`,
        ), calls: [show(wired.wires, line)] };
      }
      const single = wanted.constant !== undefined;
      const text = code[line - 1] ?? '';
      const changed = text.replace(new RegExp(single ? `(=\\s*|\\s)${wanted.pin}(?=\\s*;?\\s*(//.*)?$)` : `(\\(\\s*)${wanted.pin}\\b`), `$1${wired.pin}`);
      return { text: single
        ? say(
            `Le plus simple est de changer le programme : la constante doit valoir \`${wired.pin}\`. Vous pouvez aussi déplacer le fil vers la broche ${wanted.pin}.`,
            `The simplest is to change the program: the constant must be \`${wired.pin}\`. You can also move the wire to pin ${wanted.pin}.`,
          )
        : say(
            `Le plus simple est de déplacer le fil vers la broche \`${wanted.pin}\`. Sinon, remplacez \`${wanted.pin}\` par \`${wired.pin}\` dans le programme, lignes ${wanted.lines.join(', ')} : je vous propose la première.`,
            `The simplest is to move the wire to pin \`${wanted.pin}\`. Otherwise, replace \`${wanted.pin}\` with \`${wired.pin}\` in the program, lines ${wanted.lines.join(', ')}: here is the first one.`,
          ),
      calls: [show(wired.wires, line), ...(changed !== text ? [fix(line, changed)] : [])] };
    }

    if (checkpoint) {
      const delays = code.flatMap((text, index) => (/\bdelay\s*\(\s*\d+\s*\)/.test(text) ? [index + 1] : []));
      const seconds = /second/.test(plain(checkpoint.instruction));
      const missing = checkpoint.missing[0];
      if (level === 1 || !delays.length) {
        return { text: missing
          ? say(`Il reste un point à régler : ${missing}\n\nRelisez la consigne, puis cherchez ce qui, dans votre montage ou votre programme, décide de cela.`, `One thing is left: ${missing}\n\nRead the instruction again, then look for what decides this in your circuit or your program.`)
          : say('Commencez par vérifier votre essai : le résultat dira ce qui manque. Je pourrai alors vous aider précisément.', 'Start by checking your attempt: the result will say what is missing. I can then help you precisely.'), calls: [] };
      }
      if (level === 2 || !seconds) {
        return { text: say(
          'Un clignotement, c’est un temps allumé plus un temps éteint. Pour un clignotement par seconde, les deux ensemble doivent durer `1000` millisecondes : combien pour chacun ?',
          'A blink is a time on plus a time off. For one blink per second, both together must last `1000` milliseconds: how much for each?',
        ), calls: [show([], delays[0])] };
      }
      const line = delays.find(at => !/delay\s*\(\s*500\s*\)/.test(code[at - 1]!)) ?? delays[0]!;
      return { text: say(
        'Il faut `500` millisecondes allumée et `500` éteinte. Je vous propose la première ligne ; faites la même chose pour l’autre `delay`, puis vérifiez.',
        'It takes `500` milliseconds on and `500` off. Here is the first line; do the same for the other `delay`, then check.',
      ), calls: [show([], line), ...(/500/.test(code[line - 1]!) ? [] : [fix(line, code[line - 1]!.replace(/delay\s*\(\s*\d+\s*\)/, 'delay(500)'))])] };
    }

    if (/marche pas|probleme|work|wrong/.test(question)) {
      return { text: say(
        'Je ne vois pas d’erreur : les broches que le programme utilise sont bien celles du circuit. Lancez la simulation, puis dites-moi ce que vous attendiez et ce que vous voyez.',
        'I see no mistake: the pins the program uses are those of the circuit. Run the simulation, then tell me what you expected and what you see.',
      ), calls: [] };
    }
  }

  // --- Questions of the course, from anywhere.
  if (/alarme|recul|distance|ultrason|parking|alarm|reversing/.test(question)) {
    return { text: say(
      'Il vous faut trois composants : une carte Uno, un capteur de distance `HC-SR04` et un buzzer.\n\nLe principe : plus l’obstacle est proche, plus les bips sont rapides. Partez du montage qui mesure la distance, puis ajoutez le buzzer.',
      'You need three parts: an Uno board, an `HC-SR04` distance sensor and a buzzer.\n\nThe idea: the closer the obstacle, the faster the beeps. Start from the circuit that measures the distance, then add the buzzer.',
    ), calls: offer('ex-11-hcsr04', 'ex-09-buzzer') };
  }
  if (/debut|commencer|begin|start/.test(question)) {
    return { text: say(
      'Commencez par faire clignoter une LED : c’est court, et tout se fait dans le simulateur, sans matériel.\n\nEnsuite, ajoutez un bouton pour commander la LED. Vous aurez vu l’essentiel : une sortie, puis une entrée.',
      'Start by making an LED blink: it is short, and everything happens in the simulator, with no hardware.\n\nThen add a button to control the LED. You will have seen the essentials: an output, then an input.',
    ), calls: offer('ex-01-blink', 'ex-04-button-pullup') };
  }
  if (/servo/.test(question)) {
    return { text: say(
      'Un servomoteur tourne jusqu’à un angle précis, entre 0 et 180 degrés, puis le garde.\n\nLa carte lui envoie une impulsion toutes les 20 ms : sa durée donne l’angle. La bibliothèque `Servo` s’en charge avec `write(90)`.',
      'A servo turns to a precise angle, between 0 and 180 degrees, then holds it.\n\nThe board sends it a pulse every 20 ms: its length gives the angle. The `Servo` library does it for you with `write(90)`.',
    ), calls: offer('ex-10-servo') };
  }
  if (/resistance|resistor|ohm/.test(question)) {
    return { text: say(
      'Une résistance limite le courant, un peu comme un robinet limite l’eau.\n\nSans elle, une LED laisse passer trop de courant et peut griller. Avec une carte Arduino en 5 V, une résistance de `220 Ω` convient à une LED.',
      'A resistor limits the current, a little like a tap limits water.\n\nWithout it, an LED lets too much current through and may burn out. With a 5 V Arduino board, a `220 Ω` resistor suits an LED.',
    ), calls: offer('ex-02-pwm-led') };
  }
  return { text: say(
    'Je suis en mode démonstration : je connais seulement quelques situations préparées. Essayez « À quoi sert une résistance ? » ou « Je veux fabriquer une alarme de recul ».',
    'I am in demonstration mode: I only know a few prepared situations. Try “What is a resistor for?” or “I want to build a reversing alarm”.',
  ), calls: [] };
}

/** The answer as the real model streams it. */
export function demoStream(answer: DemoAnswer, pace = { first: 600, word: 28 }): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const wait = (ms: number) => new Promise(done => setTimeout(done, ms));
  async function* events() {
    await wait(pace.first);
    for (const delta of answer.text.match(/\s*\S+/g) ?? []) {
      yield { type: 'response.output_text.delta', delta };
      await wait(pace.word);
    }
    for (const [i, call] of answer.calls.entries()) {
      yield { type: 'response.output_item.done', item: { type: 'function_call', call_id: `call_${i}`, name: call.name, arguments: JSON.stringify(call.arguments) } };
    }
    yield { type: 'response.completed' };
  }
  const source = events();
  return new ReadableStream({
    async pull(controller) {
      const { value, done } = await source.next();
      if (done) controller.close();
      else controller.enqueue(encoder.encode(`event: ${value.type}\ndata: ${JSON.stringify(value)}\n\n`));
    },
    async cancel() { await source.return(undefined); },
  });
}
