/* eslint-disable @typescript-eslint/no-explicit-any -- untrusted JSON is validated field by field */
import type PocketBase from 'pocketbase';
import type { RecordModel } from 'pocketbase';
import type { AdminOrder, AdminProduct, Delivery, Order, OrderStatus, Product } from '#shared/types/shop';
import { PRODUCT_CATEGORIES, PRODUCT_STATUSES } from '#shared/types/shop';

/** Expects the record expanded with `themes`. */
export function toProduct(record: RecordModel): Product {
  return {
    id: record.id,
    slug: record.slug,
    name: record.name,
    name_fr: record.name_fr ?? '',
    description: record.description ?? '',
    description_fr: record.description_fr ?? '',
    category: record.category,
    part: record.part ?? '',
    color: toCourseColor(record.color) ?? 'sky',
    price: record.price ?? 0,
    stock: record.stock ?? 0,
    contents: cleanLines(record.contents),
    themes: (record.expand?.themes ?? []).map(toTheme),
  };
}

export const toAdminProduct = (record: RecordModel): AdminProduct => ({ ...toProduct(record), status: record.status, order: record.order ?? 0 });

export const publicProducts = (pb: PocketBase): Promise<RecordModel[]> =>
  pb.collection('products').getFullList({ filter: 'status = "public"', sort: 'order,name', expand: 'themes' });

export function toOrder(record: RecordModel): Order {
  return {
    id: record.id,
    number: record.number,
    lines: record.lines ?? [],
    total: record.total ?? 0,
    currency: record.currency,
    status: record.status,
    delivery: record.delivery,
    created: record.created,
  };
}

/** Expects the record expanded with `user`. */
export const toAdminOrder = (record: RecordModel): AdminOrder => ({
  ...toOrder(record),
  buyer: { ...toPublicUser(record.expand?.user), email: record.expand?.user?.email ?? '' },
});

const text = (value: unknown, max: number): string => (typeof value === 'string' ? value.trim().slice(0, max) : '');

/** Where to send an order; the phone, the postal code and the note may be empty. */
export function deliveryFields(body: any): Delivery {
  const delivery: Delivery = {
    name: text(body?.name, 120),
    phone: text(body?.phone, 40),
    address: text(body?.address, 300),
    postal: text(body?.postal, 20),
    city: text(body?.city, 120),
    country: text(body?.country, 80),
    note: text(body?.note, 1000),
  };
  if (!delivery.name || !delivery.address || !delivery.city || !delivery.country) {
    throw createError({ statusCode: 400, statusMessage: 'A name, an address, a city and a country are required' });
  }
  return delivery;
}

/** The fields of a product an administrator sends; with `creating`, the required ones must be there. */
export async function productFields(pb: PocketBase, body: any, creating: boolean): Promise<Record<string, unknown>> {
  const data: Record<string, unknown> = {};
  const bad = (statusMessage: string) => createError({ statusCode: 400, statusMessage });
  if (body?.name !== undefined || creating) {
    data.name = text(body?.name, 120);
    if (!data.name) throw bad('A name of 1 to 120 characters is required');
    if (creating) data.slug = slugify(String(data.name));
  }
  if (body?.category !== undefined || creating) {
    if (!PRODUCT_CATEGORIES.includes(body?.category)) throw bad('Unknown category');
    data.category = body.category;
  }
  if (body?.status !== undefined || creating) {
    data.status = body?.status ?? 'draft';
    if (!PRODUCT_STATUSES.includes(data.status as any)) throw bad('Unknown status');
  }
  for (const field of ['price', 'stock'] as const) {
    if (body?.[field] === undefined) {
      if (creating) throw bad(`${field} is required`);
      continue;
    }
    if (!Number.isInteger(body[field]) || body[field] < 0 || body[field] > 10_000_000) throw bad(`${field} must be a whole number, zero or more`);
    data[field] = body[field];
  }
  if (body?.name_fr !== undefined) data.name_fr = text(body.name_fr, 120);
  if (body?.description !== undefined) data.description = text(body.description, 5000);
  if (body?.description_fr !== undefined) data.description_fr = text(body.description_fr, 5000);
  if (body?.part !== undefined) data.part = text(body.part, 60);
  if (body?.color !== undefined) data.color = toCourseColor(body.color) ?? '';
  if (body?.contents !== undefined) data.contents = cleanLines(body.contents);
  if (body?.themes !== undefined) data.themes = await checkedThemes(pb, body.themes);
  if (body?.order !== undefined) data.order = Math.trunc(Number(body.order)) || 0;
  return data;
}

// --- Stock ------------------------------------------------------------------------

let queue: Promise<unknown> = Promise.resolve();
/** Changes of the stock run one after the other, so that two orders never take the same piece. */
export function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const result = queue.then(work, work);
  queue = result.catch(() => undefined);
  return result;
}

/** Puts back what an order had taken; a product deleted since is skipped. */
export async function restock(pb: PocketBase, lines: { product: string; count: number }[]) {
  await Promise.allSettled(lines.map(line => pb.collection('products').update(line.product, { 'stock+': line.count })));
}

/** Moves an order on, puts the stock back when it is cancelled, and tells the other side. */
export function moveOrder(pb: PocketBase, id: string, to: OrderStatus, actor: RecordModel): Promise<RecordModel> {
  return inTurn(async () => {
    const order = await pb.collection('orders').getOne(id);
    if (!nextOrderStatuses(order.status).includes(to)) {
      throw createError({ statusCode: 409, statusMessage: 'This order can no longer be changed that way' });
    }
    const updated = await pb.collection('orders').update(id, { status: to }, { expand: 'user' });
    if (to === 'cancelled') await restock(pb, order.lines);
    const notice = { type: 'order' as const, title: order.number, detail: to };
    if (order.user === actor.id) await notifyAdmins(pb, { ...notice, actor: actor.id, link: '/admin?tab=orders' });
    else await notify(pb, order.user, { ...notice, link: '/me/orders' });
    return updated;
  });
}
