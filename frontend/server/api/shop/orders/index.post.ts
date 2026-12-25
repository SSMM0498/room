import type { Order, OrderLine } from '#shared/types/shop';

/**
 * Places an order. Prices come from the database, never from the browser, which only
 * sends the total it showed: if it has changed since, the buyer sees the new one first.
 * Nothing is paid here: the payment is arranged with the buyer once the order is confirmed.
 */
export default defineEventHandler(async (event): Promise<Order> => {
  const user = await requireVerified(event);
  accountRateLimit(`order:${user.id}`, 10, 60 * 60 * 1000);
  const body = await readBody<{ lines?: unknown; total?: number; delivery?: unknown }>(event);
  const delivery = deliveryFields(body?.delivery);
  const wanted = cleanLines(body?.lines);
  if (!wanted.length) throw createError({ statusCode: 400, statusMessage: 'The cart is empty' });

  const pb = await adminPb();
  const order = await inTurn(async () => {
    const waiting = await pb.collection('orders').getFullList({ filter: pb.filter('user = {:u} && status = "received"', { u: user.id }), fields: 'lines' });
    const pieces = [wanted, ...waiting.map(one => one.lines as { count: number }[])].flat().reduce((sum, line) => sum + (line.count || 0), 0);
    if (waiting.length >= MAX_WAITING_ORDERS || pieces > MAX_WAITING_PIECES) {
      throw createError({ statusCode: 429, statusMessage: 'Too much is waiting for confirmation', data: { code: 'waiting' } });
    }
    const products = await publicProducts(pb);
    const lines: OrderLine[] = [];
    const short: string[] = [];
    for (const { slug, count } of wanted) {
      const product = products.find(p => p.slug === slug);
      if (!product || product.stock < count) short.push(slug);
      else lines.push({ product: product.id, slug, name: product.name, name_fr: product.name_fr ?? '', price: product.price, count });
    }
    if (short.length) throw createError({ statusCode: 409, statusMessage: 'Not enough stock', data: { code: 'stock', slugs: short } });
    const total = orderTotal(lines);
    if (total !== body.total) throw createError({ statusCode: 409, statusMessage: 'The prices have changed', data: { code: 'price' } });

    const taken: OrderLine[] = [];
    try {
      for (const line of lines) {
        await pb.collection('products').update(line.product, { 'stock-': line.count });
        taken.push(line);
      }
      return await pb.collection('orders').create({
        number: `R${Date.now().toString(36).toUpperCase()}`,
        user: user.id,
        lines,
        total,
        currency: SHOP_CURRENCY,
        status: 'received',
        delivery,
      });
    } catch (error) {
      await restock(pb, taken);
      console.error('[shop] order failed:', error instanceof Error ? error.message : error);
      throw createError({ statusCode: 500, statusMessage: 'The order could not be saved' });
    }
  });

  await notifyAdmins(pb, { type: 'new_order', actor: user.id, title: order.number, link: '/admin?tab=orders' });
  return toOrder(order);
});
