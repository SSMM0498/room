import type { KitLine, Product } from '#shared/types/shop';

/** The products on sale, shared by the shop, the cart and the parts of a course. */
export const useProducts = () => useFetch<Product[]>('/api/shop/products', { key: 'shop-products', default: () => [] });

export const productName = (product: { name: string; name_fr: string }, locale: string): string =>
  (locale === 'fr' && product.name_fr) || product.name;
export const productAbout = (product: Pick<Product, 'description' | 'description_fr'>, locale: string): string =>
  (locale === 'fr' && product.description_fr) || product.description;

/** The cart, kept in this browser (plugins/cart.client.ts): a visitor can fill it before signing in. */
export function useCart() {
  const lines = useState<KitLine[]>('cart', () => []);
  const toast = useToast();
  const { t } = useI18n();

  const count = computed(() => lines.value.reduce((sum, line) => sum + line.count, 0));
  const countOf = (slug: string) => lines.value.find(line => line.slug === slug)?.count ?? 0;

  function set(slug: string, wanted: number) {
    const others = lines.value.some(line => line.slug === slug)
      ? lines.value.map(line => (line.slug === slug ? { slug, count: wanted } : line))
      : [...lines.value, { slug, count: wanted }];
    lines.value = cleanLines(others);
  }

  /** Adds products, as many as the stock allows, and says so. */
  function add(items: { product: Pick<Product, 'slug' | 'stock'>; count: number }[]) {
    let short = false;
    for (const { product, count: more } of items) {
      const wanted = countOf(product.slug) + more;
      const possible = Math.min(wanted, product.stock, MAX_PER_LINE);
      if (possible < wanted) short = true;
      if (possible > countOf(product.slug)) set(product.slug, possible);
    }
    toast.add({ title: t(short ? 'shop.cart.addedShort' : 'shop.cart.added'), color: short ? 'warning' : 'success' });
  }

  return { lines, count, countOf, set, add, remove: (slug: string) => set(slug, 0), clear: () => { lines.value = []; } };
}
