import type { Product } from '#shared/types/shop';

/** Everything on sale: the shop is small enough to be sent whole, and the cart needs it too. */
export default defineEventHandler(async (): Promise<Product[]> => (await publicProducts(await adminPb())).map(toProduct));
