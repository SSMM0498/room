import { beforeAll, describe, expect, it } from 'vitest';
import type { DesignItem, DesignModel, Vec3 } from '../../app/types/design';
import {
  newDesignCheckpoint, runDesignCheck, sanitizeDesignCheckpoints, verifyDesignCheckpoint, type DesignCheck,
} from '../../app/lib/design/course/checkpoints';
import { loadKernel, type DesignKernel } from '../../app/lib/design/kernel';
import { addOpening, addShape, addTemplate, emptyModel, groupItems } from '../../app/lib/design/model';
import { templateOf } from '../../app/lib/design/templates';

let kernel: DesignKernel;
beforeAll(async () => {
  kernel = await loadKernel();
});

const LOCALES = ['fr', 'en'] as const;
const uno = templateOf('arduino-uno')!;
const fits: DesignCheck = { kind: 'fits', ref: 'arduino-uno' };

/** Runs a check in both languages and returns both messages. */
function expectCheck(model: DesignModel, check: DesignCheck, ok: boolean): { fr: string; en: string } {
  const messages = { fr: '', en: '' };
  for (const locale of LOCALES) {
    const outcome = runDesignCheck(model, check, kernel, locale);
    expect(outcome.ok, `${locale}: ${outcome.message}`).toBe(ok);
    expect(outcome.check).toBe(check);
    expect(outcome.message).not.toBe('');
    messages[locale] = outcome.message;
  }
  expect(messages.fr).not.toBe(messages.en);
  return messages;
}

function solid(model: DesignModel, size: Vec3, pos: Vec3, hole = false): DesignItem {
  const item = addShape(model, 'box', [0, 0], hole);
  item.size = [...size];
  item.pos = [...pos];
  return item;
}

function group(model: DesignModel, items: DesignItem[]): DesignItem {
  return groupItems(model, items.map(item => item.id), kernel.groupBox(model, items)!)!;
}

/** A box dug by a hole, grouped. */
function dug(model: DesignModel) {
  const body = addShape(model, 'box');
  const hole = addShape(model, 'cylinder', [0, 0], true);
  hole.size = [10, 10, 40];
  return group(model, [body, hole]);
}

describe('checking that a shape is there', () => {
  const check: DesignCheck = { kind: 'shape', shape: 'box', min: 1 };

  it('passes when it is, and fails when it is missing', () => {
    const model = emptyModel();
    const missing = expectCheck(model, check, false);
    addShape(model, 'box');
    const present = expectCheck(model, check, true);
    expect(present.en).not.toBe(missing.en);
    expect(present.fr).not.toBe(missing.fr);
  });

  it('counts up to the number asked', () => {
    const model = emptyModel();
    addShape(model, 'box');
    const two: DesignCheck = { ...check, min: 2 };
    expect(expectCheck(model, two, false).en).toContain('2');
    addShape(model, 'box', [40, 0]);
    expectCheck(model, two, true);
  });

  it('counts only holes, or only solids, when asked', () => {
    const model = emptyModel();
    addShape(model, 'box');
    expectCheck(model, { ...check, hole: true }, false);
    expectCheck(model, { ...check, hole: false }, true);
    addShape(model, 'box', [40, 0], true);
    expectCheck(model, { ...check, hole: true }, true);
  });

  it('counts the shapes inside groups', () => {
    const model = emptyModel();
    dug(model);
    expectCheck(model, check, true);
    expectCheck(model, { kind: 'shape', shape: 'cylinder', min: 1, hole: true }, true);
    expectCheck(model, { kind: 'shape', shape: 'group', min: 1 }, true);
  });
});

describe('checking that a part is dug', () => {
  const check: DesignCheck = { kind: 'hole', min: 1 };

  it('does not count a hole left alone', () => {
    const model = emptyModel();
    addShape(model, 'box');
    addShape(model, 'cylinder', [0, 0], true);
    expectCheck(model, check, false);
  });

  it('counts a hole grouped with a solid, up to the number asked', () => {
    const model = emptyModel();
    dug(model);
    expectCheck(model, check, true);
    expect(expectCheck(model, { kind: 'hole', min: 2 }, false).en).toContain('2');
    dug(model);
    expectCheck(model, { kind: 'hole', min: 2 }, true);
  });

  it('does not count holes grouped together with no solid', () => {
    const model = emptyModel();
    group(model, [addShape(model, 'box', [0, 0], true), addShape(model, 'box', [5, 0], true)]);
    expectCheck(model, check, false);
  });
});

describe('checking dimensions and volume', () => {
  const size: DesignCheck = { kind: 'size', size: [40, 30, 20], tolerance: 0.5 };

  it('passes within the tolerance', () => {
    const model = emptyModel();
    const box = solid(model, [40, 30, 20], [0, 0, 10]);
    expectCheck(model, size, true);
    box.size = [40.4, 30, 20];
    expectCheck(model, size, true);
  });

  it('names the side that is wrong', () => {
    const model = emptyModel();
    solid(model, [40, 30, 22], [0, 0, 11]);
    const messages = expectCheck(model, size, false);
    for (const message of [messages.fr, messages.en]) {
      expect(message).toContain('Z : 22');
      expect(message).not.toContain('X :');
      expect(message).not.toContain('Y :');
    }
  });

  it('leaves a side free when it is null', () => {
    const model = emptyModel();
    solid(model, [40, 30, 99], [0, 0, 50]);
    expectCheck(model, { kind: 'size', size: [40, 30, null], tolerance: 0.5 }, true);
  });

  it('has nothing to print in an empty model, with a lone hole or a template', () => {
    const empty = emptyModel();
    const hole = emptyModel();
    addShape(hole, 'box', [0, 0], true);
    const part = emptyModel();
    addTemplate(part, uno);
    for (const model of [empty, hole, part]) {
      expect(expectCheck(model, size, false).en).toContain('Nothing to print');
      expect(expectCheck(model, { kind: 'volume', min: 0, max: 1e9 }, false).en).toContain('Nothing to print');
    }
  });

  it('checks that the volume is in the range', () => {
    const model = emptyModel();
    solid(model, [10, 10, 10], [0, 0, 5]);
    const right = expectCheck(model, { kind: 'volume', min: 900, max: 1100 }, true);
    const little = expectCheck(model, { kind: 'volume', min: 2000, max: 3000 }, false);
    const much = expectCheck(model, { kind: 'volume', min: 100, max: 500 }, false);
    expect(new Set([right.en, little.en, much.en]).size).toBe(3);
    expect(little.en).toContain('Not enough');
    expect(much.en).toContain('Too much');
  });
});

/**
 * An open tray around the Uno standing at the origin (turned a quarter when
 * `turned`): a floor of 2 mm, walls of 3 mm, the board resting on the floor.
 * `openings` picks which passages of the template are dug.
 */
function tray(turned: boolean, openings: (id: string) => boolean) {
  const model = emptyModel();
  const part = addTemplate(model, uno);
  if (turned) part.rot = [0, 0, 90];
  const outer = solid(model, turned ? [60, 82, 18] : [82, 60, 18], [0, 0, 7]);
  const cavity = solid(model, turned ? [55, 76, 20] : [76, 55, 20], [0, 0, 10], true);
  const holes = uno.openings.filter(opening => openings(opening.id)).map(opening => addOpening(model, part, opening.shape));
  group(model, [outer, cavity, ...holes]);
  return model;
}

const isScrew = (id: string) => id.startsWith('screw-');

describe('checking that an electronic part fits', () => {
  it('asks for the template when it is absent', () => {
    const model = emptyModel();
    addShape(model, 'box');
    expect(expectCheck(model, fits, false).en).toContain('Place the template');
  });

  it('asks for a part around a template left alone', () => {
    const model = emptyModel();
    addTemplate(model, uno);
    addShape(model, 'box', [200, 0], true);
    expect(expectCheck(model, fits, false).en).toContain('Build the part');
  });

  it('fails when a solid goes through the template', () => {
    const model = emptyModel();
    addTemplate(model, uno);
    solid(model, [20, 20, 20], [0, 0, 10]);
    expect(expectCheck(model, fits, false).en).toContain('goes through');
  });

  it('passes with a solid far away', () => {
    const model = emptyModel();
    addTemplate(model, uno);
    solid(model, [10, 10, 10], [200, 200, 5]);
    expectCheck(model, fits, true);
  });

  describe.each([['lying along X', false], ['turned a quarter', true]] as const)('in a tray, %s', (_name, turned) => {
    it('fails while the floor covers the screws', () => {
      expect(expectCheck(tray(turned, () => false), fits, false).en).toContain('Opening blocked: Screw');
    });

    it('fails while the side wall covers the sockets', () => {
      expect(expectCheck(tray(turned, isScrew), fits, false).en).toMatch(/Opening blocked: (USB socket|Power jack)/);
      expect(expectCheck(tray(turned, id => id !== 'jack'), fits, false).en).toContain('Power jack');
      expect(expectCheck(tray(turned, id => id !== 'usb'), fits, false).en).toContain('USB');
    });

    it('passes once every opening is dug', () => {
      expectCheck(tray(turned, () => true), fits, true);
    });
  });

  it('passes when one of two placed templates fits', () => {
    const model = emptyModel();
    addTemplate(model, uno);
    addTemplate(model, uno, [300, 0]);
    solid(model, [20, 20, 20], [0, 0, 10]);
    expectCheck(model, fits, true);
  });
});

describe('verifying a checkpoint', () => {
  const quiz = { question: '?', choices: [{ text: 'no', correct: false }, { text: 'yes', correct: true }], explanation: 'Because.' };
  const shape = (kind: 'box' | 'sphere'): DesignCheck => ({ kind: 'shape', shape: kind, min: 1 });
  const model = emptyModel();
  addShape(model, 'box');

  it('passes when every check does, and fails when one does not', () => {
    const cp = { ...newDesignCheckpoint(10, 'T'), checks: [shape('box')] };
    expect(verifyDesignCheckpoint(cp, model, kernel, 'en')).toMatchObject({ ok: true, outcomes: [{ ok: true }] });
    cp.checks.push(shape('sphere'));
    const result = verifyDesignCheckpoint(cp, model, kernel, 'fr');
    expect(result.ok).toBe(false);
    expect(result.outcomes.map(outcome => outcome.ok)).toEqual([true, false]);
    expect(result.quiz).toBeUndefined();
  });

  it('needs the right answer to the question', () => {
    const cp = { ...newDesignCheckpoint(10, 'T'), checks: [shape('box')], quiz };
    for (const answer of [null, 0, 5]) {
      expect(verifyDesignCheckpoint(cp, model, kernel, 'en', answer)).toMatchObject({ ok: false, quiz: { ok: false, explanation: 'Because.' } });
    }
    expect(verifyDesignCheckpoint(cp, model, kernel, 'en', 1)).toMatchObject({ ok: true, quiz: { ok: true, explanation: 'Because.' } });
  });

  it('needs all the right answers, and no other, when there are several', () => {
    const several = { ...quiz, choices: [{ text: 'a', correct: true }, { text: 'b', correct: false }, { text: 'c', correct: true }] };
    const cp = { ...newDesignCheckpoint(10, 'T'), quiz: several };
    for (const answer of [0, [0], [0, 1, 2], []]) expect(verifyDesignCheckpoint(cp, model, kernel, 'en', answer).ok).toBe(false);
    expect(verifyDesignCheckpoint(cp, model, kernel, 'en', [2, 0]).ok).toBe(true);
  });

  it('starts a new one empty, at a whole millisecond', () => {
    const cp = newDesignCheckpoint(12.6, 'T');
    expect(cp).toMatchObject({ t: 13, title: 'T', instruction: '', checks: [], hints: [] });
    expect(newDesignCheckpoint(12.6, 'T').id).not.toBe(cp.id);
  });
});

describe('reading checkpoints that cannot be trusted', () => {
  const cp = (over: Record<string, unknown> = {}) => ({ id: 'a', t: 10, title: 'A', instruction: '', checks: [], hints: [], ...over });

  it('gives nothing for what is not a list', () => {
    for (const value of [undefined, null, 1, 'x', {}]) expect(sanitizeDesignCheckpoints(value, 100)).toEqual([]);
  });

  it('drops the malformed ones and those outside the recording, and sorts the others', () => {
    const kept = sanitizeDesignCheckpoints([
      cp({ id: 'late', t: 100 }), null, 7, 'x',
      cp({ id: 1 }), cp({ t: '10' }), cp({ t: -1 }), cp({ t: 101 }), cp({ t: Number.NaN }),
      cp({ title: null }), cp({ checks: {} }), cp({ hints: 'x' }),
      cp({ id: 'early', t: 0, instruction: 5 }),
    ], 100);
    expect(kept.map(checkpoint => checkpoint.id)).toEqual(['early', 'late']);
    expect(kept[0]!.instruction).toBe('');
  });

  it('keeps at most three hints, all text, and only known checks', () => {
    const [kept] = sanitizeDesignCheckpoints([cp({
      hints: [1, 'a', null, 'b', 'c', 'd'],
      checks: [null, { kind: 'run' }, { kind: 'hole', min: 1 }],
    })], 100);
    expect(kept!.hints).toEqual(['a', 'b', 'c']);
    expect(kept!.checks).toEqual([{ kind: 'hole', min: 1 }]);
  });

  // Bug: a check is kept on its `kind` alone; a `size` check without `size` makes the verification throw.
  it('gives checks that can be run', () => {
    const [kept] = sanitizeDesignCheckpoints([cp({ checks: [{ kind: 'size' }] })], 100);
    const model = emptyModel();
    addShape(model, 'box');
    expect(() => verifyDesignCheckpoint(kept!, model, kernel, 'en')).not.toThrow();
  });

  // Bug: the question is kept as it is; one without choices makes the verification throw.
  it('gives a question that can be answered', () => {
    const [kept] = sanitizeDesignCheckpoints([cp({ quiz: {} })], 100);
    expect(() => verifyDesignCheckpoint(kept!, emptyModel(), kernel, 'en', 0)).not.toThrow();
  });
});
