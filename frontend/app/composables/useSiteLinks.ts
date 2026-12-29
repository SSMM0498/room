/** The pages of the site: at the bottom of the page, and in the menu of a small screen. */
export function useSiteLinks() {
  const { t } = useI18n();
  const localePath = useLocalePath();

  return computed(() => [
    { label: t('catalog.title'), icon: 'i-lucide-library', to: localePath('/catalog') },
    { label: t('shop.title'), icon: 'i-ri-shopping-bag-3-line', to: localePath('/shop') },
    { label: t('footer.about'), icon: 'i-lucide-info', to: localePath('/about') },
    { label: t('footer.contact'), icon: 'i-lucide-mail', to: localePath('/contact') },
    { label: t('footer.terms'), icon: 'i-lucide-file-text', to: localePath('/terms') },
    { label: t('footer.privacy'), icon: 'i-lucide-shield', to: localePath('/privacy') },
  ]);
}
