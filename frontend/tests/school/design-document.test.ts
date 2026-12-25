import { describe, expect, it } from 'vitest';
import {
  designLines, designTexts, validateDesignDocument, validateWorkshopDocument, workshopNamed, workshopOf,
} from '../../server/utils/recording-summary';
import { TEMPLATE_REFS } from '../../app/lib/design/templates';

const item = (id: string, over: Record<string, unknown> = {}) => ({
  id, kind: 'box', size: [10, 10, 10], pos: [0, 0, 5], rot: [0, 0, 0], ...over,
});
const model = (...items: unknown[]) => ({ format: 1, unit: 'mm', items });
const montage = { format: 1, parts: [], wires: [], code: { mode: 'text', text: 'void setup(){}' } };
/** A template that the server knows, when the workshop has any. */
const ref = [...TEMPLATE_REFS][0];

describe('which workshop', () => {
  it('reads the workshop of a record, the Arduino one by default', () => {
    expect(workshopOf({ workshop: 'design' })).toBe('design');
    for (const record of [{ workshop: 'arduino' }, { workshop: 'other' }, {}, null, undefined]) {
      expect(workshopOf(record)).toBe('arduino');
    }
  });

  it('reads the workshop a request names', () => {
    expect(workshopNamed('design')).toBe('design');
    for (const value of ['arduino', 'Design', '', 1, null, undefined, ['design']]) expect(workshopNamed(value)).toBe('arduino');
  });
});

describe('validateDesignDocument', () => {
  it('accepts a valid model and keeps only what the workshop knows', () => {
    const given = { ...model(item('a', { name: 'Lid', evil: 1 })), owner: 'someone' };
    expect(validateDesignDocument(given)).toEqual({ document: model(item('a', { name: 'Lid' })) });
  });

  it('gives the reason of each refusal', () => {
    const problem = (value: unknown) => validateDesignDocument(value);
    expect(problem(null)).toEqual({ problem: 'bad-format' });
    expect(problem(montage)).toEqual({ problem: 'bad-format' });
    expect(problem({ format: 1, unit: 'mm' })).toEqual({ problem: 'bad-items' });
    expect(problem(model(item('a', { size: [0, 1, 1] })))).toEqual({ problem: 'bad-item' });
    expect(problem(model(item('a'), item('a')))).toEqual({ problem: 'duplicate-id' });
    expect(problem(model(item('a', { parent: 'x' })))).toEqual({ problem: 'bad-parent' });
    const cycle = model(item('a', { kind: 'group', parent: 'b' }), item('b', { kind: 'group', parent: 'a' }));
    expect(problem(cycle)).toEqual({ problem: 'too-deep' });
    expect(problem(model(...Array.from({ length: 501 }, (_, i) => item(`i${i}`))))).toEqual({ problem: 'too-many-items' });
  });

  it('refuses a template that the school does not have', () => {
    expect(validateDesignDocument(model(item('t', { kind: 'template', props: { ref: 'no-such-part' } })))).toEqual({ problem: 'bad-item' });
  });

  it.skipIf(!ref)('accepts a template that the school has', () => {
    const given = model(item('t', { kind: 'template', props: { ref } }));
    expect(validateDesignDocument(given)).toEqual({ document: given });
  });

  // `too-large` cannot be reached: with only the known fields, 500 items stay far under 2 MB.
  it('accepts the largest model there can be', () => {
    const full = model(...Array.from({ length: 500 }, (_, i) => item(`item-${i}`.padEnd(24, 'x'), {
      name: '\u0001'.repeat(60), color: '#3b82f6', hole: true, locked: true,
      size: [123.45, 123.45, 123.45], pos: [-1234.56, -1234.56, -1234.56], rot: [-123.45, -123.45, -123.45],
      props: { sides: 64, wall: 12.34, top: 0.55, base: [123.45, 123.45, 123.45] },
    })));
    expect(validateDesignDocument(full)).toHaveProperty('document');
  });
});

describe('validateWorkshopDocument', () => {
  it('applies the rules of the workshop asked for', () => {
    expect(validateWorkshopDocument('arduino', montage)).toEqual({ document: montage });
    expect(validateWorkshopDocument('arduino', model())).toEqual({ problem: 'bad-parts' });
    expect(validateWorkshopDocument('arduino', { ...montage, code: {} })).toEqual({ problem: 'bad-code' });
    expect(validateWorkshopDocument('design', model())).toEqual({ document: model() });
    expect(validateWorkshopDocument('design', montage)).toEqual({ problem: 'bad-format' });
  });
});

describe('what a model is made of', () => {
  it('counts the top-level solids that are not templates', () => {
    const lines = designLines(model(
      item('a'),
      item('b'),
      item('h', { hole: true }),
      item('t', { kind: 'template' }),
      item('g', { kind: 'group' }),
      item('c', { kind: 'cylinder', parent: 'g' }),
      null,
      item('n', { kind: 3 }),
    ));
    expect(lines).toEqual([{ type: 'box', label: 'box', count: 2 }, { type: 'group', label: 'group', count: 1 }]);
    expect(designLines(null)).toEqual([]);
    expect(designLines({ items: 'no' })).toEqual([]);
  });

  it('gives the names of the objects', () => {
    const texts = designTexts(model(item('a', { name: 'Lid' }), item('b'), item('c', { name: '' }), item('d', { name: 4 }), null, item('e', { parent: 'a', name: 'Inner' })));
    expect(texts).toEqual(['Lid', 'Inner']);
    expect(designTexts(undefined)).toEqual([]);
  });
});
