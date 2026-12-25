<template>
  <header
    class="fixed left-0 top-0 z-50 w-full flex items-center gap-2 md:gap-4 border-gray-200 dark:border-gray-800 border-b bg-default text-gray-900 dark:text-white px-3">
    <div class="text-gray-900 dark:text-white text-3xl font-bold font-inter shrink-0">
      <LayoutLogo ref="logo" :to="localePath('/')" :trail="trail" />
    </div>

    <!-- Ask for something: for now the catalog looks for it, from ?q=. Later the
         assistant will answer here. Large on the home, where it is the way in. -->
    <DsInput
v-model="searchInput" icon="i-ri-sparkling-2-line" pill :size="isHome ? 'lg' : 'sm'" enterkeyhint="search"
      class="hidden md:block" :class="isHome ? 'flex-1 max-w-2xl mx-auto' : 'w-48 xl:w-64'"
      :placeholder="$t(isHome ? 'header.ask' : 'header.search')" :aria-label="$t('header.ask')" @keydown.enter="submitSearch">
      <template v-if="isHome || searchInput" #trailing>
        <DsButton
          v-if="isHome" size="sm" icon="i-ri-arrow-up-line" :disabled="!searchInput.trim()"
          :aria-label="$t('header.ask_send')" @click="submitSearch" />
        <DsButton
          v-else color="neutral" variant="ghost" size="xs" icon="i-ri-close-line" class="size-6"
          :aria-label="$t('catalog.filters.clearSearch')" @click="clearSearch" />
      </template>
    </DsInput>

    <DsButton
      v-if="isCatalogIndex" class="hidden md:inline-flex shrink-0" size="sm" :variant="filtersOpen ? 'solid' : 'soft'" color="neutral"
      icon="i-ri-equalizer-line" aria-controls="catalog-filters" :aria-expanded="filtersOpen" @click="filtersOpen = !filtersOpen">
      {{ $t('catalog.filters.title') }}<template v-if="activeCount"> ({{ activeCount }})</template>
    </DsButton>

    <!-- On the catalog and the shop, the columns present as tags: clicking one scrolls its
         column into view (mirrors the board's "#section" headings). -->
    <nav
      v-if="(isCatalogIndex || isShopIndex) && sectionTags.length"
      class="hidden lg:flex items-center gap-1 flex-1 min-w-0 overflow-x-auto no-scrollbar"
    >
      <button
        v-for="tag in sectionTags"
        :key="tag.id"
        type="button"
        class="shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-sm text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
        @click="goToSection(tag.id)"
      >
        <span class="font-bold text-blue-600">#</span>{{ tag.name }}
      </button>
    </nav>

    <div class="ml-auto flex items-center md:gap-1">
      <!-- On a small screen the field has no room: this button opens it over the
           header. It is tinted while a search is active. -->
      <DsButton
        ref="searchButton"
        class="md:hidden" icon="i-heroicons-magnifying-glass-20-solid" color="neutral" :variant="activeSearch ? 'soft' : 'ghost'"
        :aria-label="$t('header.ask')" :aria-expanded="searchOpen" @click="openSearch" />

      <DsPopover v-if="user && !user.verified">
        <DsButton color="warning" variant="soft" size="sm" icon="i-lucide-mail-warning">
          <span class="hidden lg:inline">{{ $t('header.verify.button') }}</span>
        </DsButton>
        <template #content>
          <div class="p-4 w-80 space-y-3">
            <p class="font-medium">{{ $t('header.verify.title') }}</p>
            <p class="text-sm text-gray-600 dark:text-gray-300">{{ $t('header.verify.text', { email: user.email }) }}</p>
            <DsButton size="sm" variant="outline" color="neutral" :loading="resending" @click="resend">
              {{ $t('header.verify.resend') }}
            </DsButton>
          </div>
        </template>
      </DsPopover>

      <span class="relative">
        <DsButton
          icon="i-ri-shopping-bag-3-line" color="neutral" variant="ghost" data-testid="cart"
          :to="localePath(cartCount ? '/shop/cart' : '/shop')" :aria-label="cartCount ? $t('shop.cart.button', cartCount) : $t('shop.title')" />
        <LayoutCount v-if="cartCount" :count="cartCount" />
      </span>
      <template v-if="user">
        <LayoutNotifications :key="user.id" />
        <LayoutCreate class="mx-1" />
      </template>

      <layout-lang-switch class="hidden lg:inline-flex" />
      <layout-color-switch class="hidden lg:inline-flex" />
      <!-- On a small screen, the filters and these two settings share one menu. -->
      <DsMenu align="end" :items="smallScreenItems">
        <DsButton class="lg:hidden" icon="i-ri-menu-line" color="neutral" variant="ghost" :aria-label="$t('header.open_menu')" />
      </DsMenu>

      <LayoutAccount v-if="user" :key="user.id" ref="account" :user="user" :items="menuItems" :logo="logo" />
      <template v-else>
        <DsButton variant="outline" color="neutral" :to="localePath('/login')" class="max-md:h-9 max-md:px-3">{{ $t('header.sign_in') }}</DsButton>
        <DsButton variant="solid" color="primary" :to="localePath('/register')" class="hidden sm:max-md:inline-flex lg:inline-flex">
          {{ $t('header.sign_up') }}
        </DsButton>
      </template>
    </div>

    <form
      v-if="searchOpen" ref="searchForm" role="search"
      class="md:hidden absolute inset-0 z-10 flex items-center gap-1 bg-default px-3"
      @submit.prevent="submitSearch" @keydown.esc="closeSearch"
    >
      <DsButton
        color="neutral" variant="ghost" icon="i-ri-arrow-left-line"
        :aria-label="$t('catalog.close')" @click="closeSearch" />
      <!-- lg: under 16px, iPhones zoom the page when the field gets the focus. -->
      <DsInput
        v-model="searchInput" icon="i-ri-sparkling-2-line" class="flex-1" pill size="lg" enterkeyhint="search"
        :placeholder="$t('header.search')" :aria-label="$t('header.ask')">
        <template v-if="searchInput" #trailing>
          <DsButton
            color="neutral" variant="ghost" size="sm" icon="i-ri-close-line"
            :aria-label="$t('catalog.filters.clearSearch')" @click="clearMobileSearch" />
        </template>
      </DsInput>
    </form>
  </header>
</template>

<script setup lang="ts">
import type { ComponentPublicInstance } from 'vue';
import type { DsMenuItem } from '~/utils/ds';
import type LayoutAccount from './account.vue';
import type LayoutLogo from './logo.vue';

const { t, locale, locales, setLocale } = useI18n();
const colorMode = useColorMode();
const localePath = useLocalePath();
const route = useRoute();
const user = useAuthUser();
const { logout, resendVerification } = useAuth();
const toast = useToast();

const trail = useTrail();
const logo = useTemplateRef<InstanceType<typeof LayoutLogo>>('logo');
const account = useTemplateRef<InstanceType<typeof LayoutAccount>>('account');

const searchInput = ref('');

const isHome = computed(() => (route.path.replace(/\/+$/, '') || '/') === localePath('/'));
const isCatalogIndex = computed(() => route.path.replace(/\/+$/, '') === localePath('/catalog'));
const isShopIndex = computed(() => route.path.replace(/\/+$/, '') === localePath('/shop'));
const { count: cartCount } = useCart();
const sectionTags = useCatalogTags();
const filtersOpen = useCatalogFiltersOpen();
const { activeCount } = useCourseFilters();

// The field follows the search on screen, also with a shared link or the back button.
const activeSearch = computed(() => (isCatalogIndex.value && typeof route.query.q === 'string' ? route.query.q : ''));
watch(activeSearch, (q) => { searchInput.value = q; }, { immediate: true });

// The small-screen search, opened by the magnifying glass and closed by leaving the page.
const searchOpen = ref(false);
const searchForm = useTemplateRef<HTMLFormElement>('searchForm');
const searchButton = useTemplateRef<ComponentPublicInstance>('searchButton');
watch(() => route.fullPath, () => { searchOpen.value = false; });

async function openSearch() {
  searchOpen.value = true;
  await nextTick();
  searchForm.value?.querySelector('input')?.focus();
}

function closeSearch() {
  searchOpen.value = false;
  searchInput.value = activeSearch.value;
  (searchButton.value?.$el as HTMLElement | undefined)?.focus();
}

/** Empties the field and stays in it, to type something else. */
function clearMobileSearch() {
  searchInput.value = '';
  searchForm.value?.querySelector('input')?.focus();
}

function goToSection(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  el.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  // Flash the column once it is in view.
  el.classList.add('highlight');
  setTimeout(() => el.classList.remove('highlight'), 1200);
}

function submitSearch() {
  searchOpen.value = false;
  const q = searchInput.value.trim();
  // On the catalog, the filters stay.
  const { q: _, ...kept } = isCatalogIndex.value ? route.query : {};
  navigateTo({ path: localePath('/catalog'), query: { ...kept, ...(q ? { q } : {}) } });
}

function clearSearch() {
  searchInput.value = '';
  if (isCatalogIndex.value && route.query.q) submitSearch();
}

const smallScreenItems = computed<DsMenuItem[][]>(() => [
  ...(isCatalogIndex.value ? [[{ label: t('catalog.filters.title'), icon: 'i-ri-equalizer-line', onSelect: () => { filtersOpen.value = !filtersOpen.value; } }]] : []),
  locales.value.map(l => ({
    label: l.name ?? l.code,
    icon: l.code === locale.value ? 'i-ri-check-line' : 'i-ri-global-line',
    onSelect: () => { void setLocale(l.code); },
  })),
  [colorMode.value === 'dark'
    ? { label: t('header.light_mode'), icon: 'i-ri-sun-line', onSelect: () => { colorMode.preference = 'light'; } }
    : { label: t('header.dark_mode'), icon: 'i-ri-moon-line', onSelect: () => { colorMode.preference = 'dark'; } }],
]);

const menuItems = computed<DsMenuItem[][]>(() => {
  if (!user.value) return [];
  const account: DsMenuItem[] = [
    { label: t('header.menu.my_courses'), icon: 'i-lucide-graduation-cap', to: localePath('/my-courses') },
    { label: t('header.menu.my_montages'), icon: 'i-lucide-cpu', to: localePath('/me/montages') },
    { label: t('header.menu.publish'), icon: 'i-lucide-upload', to: localePath('/publish') },
    { label: t('header.menu.my_contents'), icon: 'i-lucide-folder-open', to: localePath('/me/contents') },
    { label: t('shop.orders.title'), icon: 'i-lucide-package', to: localePath('/me/orders') },
  ];
  const settings: DsMenuItem[] = [
    { label: t('header.menu.profile'), icon: 'i-lucide-user', to: localePath(`/profile/${user.value.username}`) },
    { label: t('header.menu.settings'), icon: 'i-lucide-settings', to: localePath('/settings') },
  ];
  if (user.value.role === 'admin') {
    settings.push({ label: t('header.menu.admin'), icon: 'i-lucide-shield', to: localePath('/admin') });
  }
  return [
    [{ label: `@${user.value.username}`, type: 'label' }],
    account,
    settings,
    [{ label: t('header.menu.logout'), icon: 'i-lucide-log-out', onSelect: () => handleLogout() }],
  ];
});

async function handleLogout() {
  void account.value?.leave();
  await logout();
  await navigateTo(localePath('/'));
}

const resending = ref(false);
async function resend() {
  resending.value = true;
  try {
    await resendVerification();
    toast.add({ title: t('header.verify.sent'), color: 'success' });
  } catch (error) {
    const retryAfter = accountErrorData(error).retryAfter;
    toast.add({
      title: retryAfter ? t('header.verify.wait', { seconds: retryAfter }) : t('header.verify.failed'),
      color: 'warning',
    });
  } finally {
    resending.value = false;
  }
}
</script>

<style scoped lang="css">
@reference "tailwindcss";

header {
  @apply h-[60px];
}

</style>
