import { beforeAll, describe, expect, it } from 'vitest';
import type { DesignItem, DesignModel } from '~/types/design';
import type { DesignKernel } from '~/lib/design/kernel';
import { COMPONENT_CATALOG } from '~/lib/arduino/parts';
import { loadKernel } from '~/lib/design/kernel';
import { checkItem } from '~/lib/design/model';
import { TEMPLATE_REFS, TEMPLATES, templateOf } from '~/lib/design/templates';

let kernel: DesignKernel;
beforeAll(async () => {
  kernel = await loadKernel();
});

/** A part of a template, by id, or a failed test. */
function partOf(ref: string, id: string): DesignItem {
  const part = templateOf(ref)?.parts.find(item => item.id === id);
  expect(part).toBeDefined();
  return part!;
}

const distance = (ref: string, a: string, b: string, axis: 0 | 1 | 2) => Math.abs(partOf(ref, a).pos[axis] - partOf(ref, b).pos[axis]);

describe('the catalogue of templates', () => {
  it('names each template once', () => {
    expect(TEMPLATES).toHaveLength(10);
    expect(TEMPLATE_REFS.size).toBe(TEMPLATES.length);
  });

  it('stands for parts the Arduino workshop has', () => {
    const known = new Set<string>(['arduino-uno', ...COMPONENT_CATALOG.map(item => item.type)]);
    for (const template of TEMPLATES) {
      if (template.part) expect(known).toContain(template.part);
    }
  });

  describe.each(TEMPLATES)('$ref', (template) => {
    it('is made of plain shapes a model accepts', () => {
      const ids = new Set(template.parts.map(part => part.id));
      expect(ids.size).toBe(template.parts.length);
      expect(template.parts.length).toBeLessThanOrEqual(15);
      for (const part of template.parts) {
        expect(checkItem(part)).toEqual(part);
        expect(part.kind).not.toBe('template');
        expect(part.parent).toBeUndefined();
      }
    });

    it('fills its size, centred', () => {
      const item: DesignItem = { id: 't', kind: 'template', size: template.size, pos: [0, 0, 0], rot: [0, 0, 0], props: { ref: template.ref } };
      const model: DesignModel = { format: 1, unit: 'mm', items: [item] };
      const built = kernel.build(model, item);
      expect(built.volume).toBeGreaterThan(0);
      for (let axis = 0; axis < 3; axis++) {
        expect(Math.abs(built.box!.min[axis]! + template.size[axis]! / 2)).toBeLessThan(0.05);
        expect(Math.abs(built.box!.max[axis]! - template.size[axis]! / 2)).toBeLessThan(0.05);
      }
    });

    it('has openings that can be dug', () => {
      expect(new Set(template.openings.map(opening => opening.id)).size).toBe(template.openings.length);
      for (const { shape } of template.openings) {
        for (const length of shape.size) expect(length).toBeGreaterThan(0);
        expect(checkItem({ id: 'o', ...shape })).not.toBeNull();
      }
    });
  });
});

describe('real dimensions', () => {
  it('keeps the outline and the holes of the Uno', () => {
    expect(partOf('arduino-uno', 'pcb').size).toEqual([68.58, 53.34, 1.6]);
    expect(distance('arduino-uno', 'hole-2', 'hole-3', 0)).toBeCloseTo(50.8, 2);
    expect(distance('arduino-uno', 'hole-2', 'hole-3', 1)).toBeCloseTo(15.24, 2);
    expect(distance('arduino-uno', 'hole-3', 'hole-4', 1)).toBeCloseTo(27.94, 2);
    // The USB socket sticks out on the -X side.
    expect(partOf('arduino-uno', 'usb').pos[0]).toBeLessThan(0);
    expect(templateOf('arduino-uno')!.size[0]).toBeCloseTo(74.93, 2);
  });

  it('keeps the holes of the display and the spacing of the others', () => {
    expect(distance('lcd-1602-i2c', 'hole-1', 'hole-2', 0)).toBeCloseTo(75, 2);
    expect(distance('lcd-1602-i2c', 'hole-1', 'hole-3', 1)).toBeCloseTo(31, 2);
    expect(distance('hc-sr04', 'sonar-1', 'sonar-2', 0)).toBeCloseTo(26, 2);
    expect(distance('led-5mm', 'anode', 'cathode', 0)).toBeCloseTo(2.54, 2);
    expect(templateOf('battery-9v')!.size).toEqual([48.5, 26.5, 17.5]);
  });
});
