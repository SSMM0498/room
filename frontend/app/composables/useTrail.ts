/** One step of the path shown after the logo: rOOm/catalogue/Blink an LED */
export interface Crumb { label: string; to?: string }

/** Pages whose name comes from the menus; the others are known by their title (useTrailTitle). */
const PAGES: Record<string, string> = {
  '/catalog': 'header.catalog',
  '/shop': 'shop.title',
  '/me/orders': 'shop.orders.title',
  '/my-courses': 'header.menu.my_courses',
  '/me/montages': 'header.menu.my_montages',
  '/me/contents': 'header.menu.my_contents',
  '/publish': 'header.menu.publish',
  '/settings': 'header.menu.settings',
  '/admin': 'header.menu.admin',
  '/about': 'footer.about',
  '/contact': 'footer.contact',
  '/terms': 'footer.terms',
  '/privacy': 'footer.privacy',
};

const trailTitle = () => useState<{ path: string; title: string; parent?: Crumb | null }>('trail-title', () => ({ path: '', title: '' }));

/** Called by a page about one thing (a course, a montage…): its name ends the path. `parent`: what it belongs to, before it. */
export function useTrailTitle(title: MaybeRefOrGetter<string | undefined>, parent?: MaybeRefOrGetter<Crumb | null>) {
  const { path } = useRoute();
  const shown = trailTitle();
  watchEffect(() => {
    const name = toValue(title);
    if (name) shown.value = { path, title: name, parent: toValue(parent) ?? null };
  });
}

/** Where the page on screen is, from the home (which has no path). */
export function useTrail() {
  const { t } = useI18n();
  const localePath = useLocalePath();
  const route = useRoute();
  const shown = trailTitle();

  return computed<Crumb[]>(() => {
    const path = route.path.replace(/^\/fr(?=\/|$)/, '').replace(/\/+$/, '');
    const name = PAGES[path];
    if (name) return [{ label: t(name).toLowerCase() }];
    if (path.startsWith('/profile/')) return [{ label: `@${route.params.username}` }];
    if (path.startsWith('/shop/')) {
      const shop = { label: t('shop.title').toLowerCase(), to: localePath('/shop') };
      if (path === '/shop/cart') return [shop, { label: t('shop.cart.title').toLowerCase() }];
      return shown.value.path === route.path ? [shop, { label: shown.value.title }] : [shop];
    }
    if (!/^\/(catalog|montage)\//.test(path)) return [];
    const catalog = { label: t('header.catalog').toLowerCase(), to: localePath('/catalog') };
    if (shown.value.path !== route.path) return [catalog];
    return [catalog, ...(shown.value.parent ? [shown.value.parent] : []), { label: shown.value.title }];
  });
}
