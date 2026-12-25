import type { KitLine, OrderLine, OrderStatus, Product } from '../types/shop';

/** Rules of the shop shared by the pages and the server (tests/school/shop.test.ts). */

/** The one currency of the shop. */
export const SHOP_CURRENCY = 'EUR';
/** The most pieces of one product in an order. */
export const MAX_PER_LINE = 50;
/** An order takes the stock before anything is paid: an account may only hold so much until an administrator confirms. */
export const MAX_WAITING_ORDERS = 2;
export const MAX_WAITING_PIECES = 60;

/** 3900 → "39,00 €" */
export const formatPrice = (cents: number, locale: string, currency = SHOP_CURRENCY): string =>
  new Intl.NumberFormat(locale, { style: 'currency', currency }).format(cents / 100);

export const orderTotal = (lines: Pick<OrderLine, 'price' | 'count'>[]): number =>
  lines.reduce((sum, line) => sum + line.price * line.count, 0);

/** Cart lines from an untrusted source: known shape, whole counts, one line per product. */
export function cleanLines(value: unknown): KitLine[] {
  if (!Array.isArray(value)) return [];
  const counts = new Map<string, number>();
  for (const line of value) {
    const count = Math.trunc(Number(line?.count));
    if (typeof line?.slug !== 'string' || !line.slug || !(count > 0)) continue;
    counts.set(line.slug, Math.min(MAX_PER_LINE, (counts.get(line.slug) ?? 0) + count));
  }
  return [...counts].map(([slug, count]) => ({ slug, count }));
}

const NEXT: Record<OrderStatus, OrderStatus[]> = {
  received: ['confirmed', 'cancelled'],
  confirmed: ['shipped', 'cancelled'],
  shipped: ['delivered'],
  delivered: [],
  cancelled: [],
};
/** Where an order may go from here. */
export const nextOrderStatuses = (status: OrderStatus): OrderStatus[] => NEXT[status] ?? [];

/** The components on sale for the parts of a course, one line per part. */
export function productsOfParts<P extends Pick<Product, 'slug' | 'category' | 'part'>>(
  parts: { type: string; count: number }[],
  products: P[],
): { product: P; count: number }[] {
  return parts.flatMap(({ type, count }) => {
    const product = products.find(p => p.category === 'component' && p.part === type);
    return product ? [{ product, count }] : [];
  });
}

/**
 * Whether a product serves a course: a component is among its parts, a kit holds
 * all of them. `partOf` gives the part of a product from its slug.
 */
export function servesCourse(
  product: Pick<Product, 'category' | 'part' | 'contents'>,
  courseParts: string[],
  partOf: (slug: string) => string | undefined,
): boolean {
  if (!courseParts.length) return false;
  if (product.category === 'component') return !!product.part && courseParts.includes(product.part);
  const held = new Set(product.contents.map(line => partOf(line.slug)));
  return courseParts.every(part => held.has(part));
}
