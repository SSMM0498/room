import { describe, expect, it } from 'vitest';
import { cleanLines, formatPrice, MAX_PER_LINE, nextOrderStatuses, orderTotal, productsOfParts, servesCourse } from '#shared/utils/shop';
import { deliveryFields } from '../../server/utils/shop';

const component = (slug: string, part: string) => ({ slug, category: 'component' as const, part, contents: [] });
const products = [component('led', 'led'), component('board', 'arduino-uno'), component('button', 'pushbutton')];
const partOf = (slug: string) => products.find(p => p.slug === slug)?.part;

describe('cart lines', () => {
  it('drops what is not a line, and merges the same product', () => {
    expect(cleanLines([{ slug: 'led', count: 2 }, { slug: 'led', count: '3' }, { slug: '', count: 1 }, null, { slug: 'x', count: -4 }, { slug: 'y', count: 0.5 }]))
      .toEqual([{ slug: 'led', count: 5 }]);
    expect(cleanLines('led')).toEqual([]);
  });

  it('limits the count of one line', () => {
    expect(cleanLines([{ slug: 'led', count: 1e9 }])).toEqual([{ slug: 'led', count: MAX_PER_LINE }]);
  });
});

describe('orders', () => {
  it('adds up in cents', () => {
    expect(orderTotal([{ price: 10, count: 3 }, { price: 2200, count: 1 }])).toBe(2230);
    expect(formatPrice(2230, 'en')).toBe('€22.30');
  });

  it('only moves forward, and is no longer cancelled once shipped', () => {
    expect(nextOrderStatuses('received')).toEqual(['confirmed', 'cancelled']);
    expect(nextOrderStatuses('shipped')).toEqual(['delivered']);
    expect(nextOrderStatuses('cancelled')).toEqual([]);
  });

  it('needs an address', () => {
    expect(() => deliveryFields({ name: 'Ada', address: ' ', city: 'Paris', country: 'France' })).toThrow();
    expect(deliveryFields({ name: ' Ada ', address: '1 rue', city: 'Paris', country: 'France', extra: 1 }))
      .toEqual({ name: 'Ada', phone: '', address: '1 rue', postal: '', city: 'Paris', country: 'France', note: '' });
  });
});

describe('products and courses', () => {
  it('finds the components of a course, and leaves out those not on sale', () => {
    expect(productsOfParts([{ type: 'led', count: 3 }, { type: 'laser', count: 1 }], products)).toEqual([{ product: products[0], count: 3 }]);
  });

  it('offers a kit only when it holds every part', () => {
    const kit = { category: 'kit' as const, part: '', contents: [{ slug: 'led', count: 1 }, { slug: 'button', count: 1 }] };
    expect(servesCourse(kit, ['led', 'pushbutton'], partOf)).toBe(true);
    expect(servesCourse(kit, ['led', 'servo'], partOf)).toBe(false);
    expect(servesCourse(kit, [], partOf)).toBe(false);
    expect(servesCourse(products[0]!, ['led', 'servo'], partOf)).toBe(true);
  });
});
