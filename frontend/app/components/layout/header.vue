<template>
  <header
    class="fixed left-0 top-0 z-50 w-full flex items-center gap-2 md:gap-4 border-gray-200 dark:border-gray-800 border-b bg-default text-gray-900 dark:text-white px-3">
    <div class="text-gray-900 dark:text-white text-3xl font-bold font-inter shrink-0">
      <LayoutLogo ref="logo" :to="localePath('/')" :trail="trail" />
    </div>

    <!-- Ask for something: words open the catalog (?q=), a question goes to the tutor, which
         answers under the field. Large on the home, where it is the way in; on the page of a
         course or of a path, whose trail needs the room, an icon that unrolls it to the left. -->
    <div
      ref="searchBox" class="relative hidden md:block" :class="isHome ? 'flex-1 max-w-2xl mx-auto' : folds ? 'ml-auto -mr-3 size-8' : 'w-48 xl:w-64'"
      @focusin="openPanel" @focusout="onSearchLeave" @keydown.esc="onSearchEsc">
      <DsButton
        v-if="folds && !unrolled" ref="unrollButton" size="sm" icon="i-heroicons-magnifying-glass-20-solid" color="neutral" variant="ghost"
        :aria-label="$t('header.ask')" :aria-expanded="false" data-testid="search-unroll" @click="unroll" />
      <DsInput
        v-if="!folds || unrolled" v-model="searchInput" icon="i-ri-sparkling-2-line" pill :size="isHome ? 'lg' : 'sm'" enterkeyhint="search" :class="folds ? 'unroll absolute right-0 top-0 z-10 w-64 rounded-pill bg-default' : 'w-full'" autocomplete="off"
        :placeholder="$t(talking && panelOpen ? 'tutor.keep_talking' : isHome ? 'header.ask' : 'header.search')" :aria-label="$t('header.ask')"
        role="combobox" aria-autocomplete="list" :aria-controls="panelId" :aria-expanded="panelShown" :aria-activedescendant="panelShown ? panel?.active : undefined"
        data-testid="search-field" @keydown="onSearchKey" @input="panelOpen = true">
        <template v-if="isHome || folds || searchInput" #trailing>
          <DsButton
            v-if="isHome" size="sm" icon="i-ri-arrow-up-line" :disabled="!searchInput.trim()"
            :aria-label="$t('header.ask_send')" @click="sendSearch" />
          <DsButton
            v-else color="neutral" variant="ghost" size="xs" icon="i-ri-close-line" class="size-6"
            :aria-label="$t(folds ? 'catalog.close' : 'catalog.filters.clearSearch')" @click="folds ? fold() : clearSearch()" />
        </template>
      </DsInput>
      <TutorSearchPanel
        v-if="panelShown && !searchOpen" ref="panel" class="absolute top-full mt-2" :class="isHome ? 'inset-x-0' : [folds ? 'right-0' : 'left-0', 'w-[min(560px,calc(100vw-2rem))]']"
        :text="searchInput" :list-id="panelId" @search="submitSearch" @asked="searchInput = ''" @opened="leaveSearch" />
    </div>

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

    <div class="flex items-center md:gap-1" :class="folds ? 'max-md:ml-auto' : 'ml-auto'">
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

      <layout-color-switch class="hidden lg:inline-flex" />
      <!-- On a small screen, the filters and the theme share one menu. -->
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
      @submit.prevent @keydown.esc="closeSearch"
    >
      <DsButton
        color="neutral" variant="ghost" icon="i-ri-arrow-left-line"
        :aria-label="$t('catalog.close')" @click="closeSearch" />
      <!-- lg: under 16px, iPhones zoom the page when the field gets the focus. -->
      <DsInput
        v-model="searchInput" icon="i-ri-sparkling-2-line" class="flex-1" pill size="lg" enterkeyhint="search"
        autocomplete="off" :placeholder="$t(talking ? 'tutor.keep_talking' : 'header.search')" :aria-label="$t('header.ask')" @keydown="onSearchKey">
        <template v-if="searchInput" #trailing>
          <DsButton
            color="neutral" variant="ghost" size="sm" icon="i-ri-close-line"
            :aria-label="$t('catalog.filters.clearSearch')" @click="clearMobileSearch" />
        </template>
      </DsInput>
      <TutorSearchPanel
        v-if="searchInput.trim() || talking" ref="panel" class="absolute inset-x-2 top-full mt-2" :text="searchInput" :list-id="`${panelId}-small`"
        @search="submitSearch" @asked="searchInput = ''" @opened="leaveSearch" />
    </form>
  </header>
</template>

<script setup lang="ts">
import type { ComponentPublicInstance } from 'vue';
import type { DsMenuItem } from '~/utils/ds';
import type LayoutAccount from './account.vue';
import type LayoutLogo from './logo.vue';
import type TutorSearchPanel from '~/components/tutor/SearchPanel.vue';

const { t } = useI18n();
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
/** The page of a course or of a path: the field is folded into an icon. */
const folds = computed(() => ['course', 'path'].some(kind => route.path.startsWith(`${localePath('/catalog')}/${kind}/`)));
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

// What opens under the field: the choices for the text, and the conversation with the tutor.
const tutor = useTutor();
onMounted(() => { watch(() => user.value?.id, () => tutor.refresh(), { immediate: true }); });
const panelOpen = ref(false);
const panelId = useId();
const panel = ref<InstanceType<typeof TutorSearchPanel> | null>(null);
const searchBox = useTemplateRef<HTMLElement>('searchBox');
const talking = computed(() => tutor.messages.value.length > 0);
const panelShown = computed(() => panelOpen.value && (searchInput.value.trim() !== '' || talking.value));
onClickOutside(searchBox, () => {
  panelOpen.value = false;
  if (!searchInput.value.trim()) unrolled.value = false;
});
watch(() => route.fullPath, () => { panelOpen.value = false; unrolled.value = false; });

// On these pages the field is folded into an icon, and folds again once left empty.
const unrolled = ref(false);
const unrollButton = useTemplateRef<ComponentPublicInstance>('unrollButton');

async function unroll() {
  unrolled.value = true;
  await nextTick();
  searchBox.value?.querySelector('input')?.focus();
}

async function fold() {
  unrolled.value = false;
  panelOpen.value = false;
  searchInput.value = '';
  await nextTick();
  (unrollButton.value?.$el as HTMLElement | undefined)?.focus();
}

function onSearchLeave(event: FocusEvent) {
  const next = event.relatedTarget as Node | null;
  if (!unrolled.value || !next || searchBox.value?.contains(next) || searchInput.value.trim()) return;
  unrolled.value = false;
  panelOpen.value = false;
}

function onSearchEsc() {
  if (unrolled.value) void fold();
  else panelOpen.value = false;
}

/** On the catalog, a search on screen fills the field: its list only opens once something is typed. */
function openPanel() {
  if (searchInput.value !== activeSearch.value || talking.value) panelOpen.value = true;
}

function onSearchKey(event: KeyboardEvent) {
  if (panel.value?.onKey(event)) return;
  if (event.key === 'Enter' && !event.isComposing) sendSearch();
}

/** The button of the field, or Enter with its list closed: what the text calls for. */
function sendSearch() {
  const text = searchInput.value.trim();
  if (text && tutor.enabled.value && isQuestion(text)) {
    if (tutor.busy.value) return;
    tutor.ask(text);
    searchInput.value = '';
    panelOpen.value = true;
  } else if (text || isCatalogIndex.value) submitSearch();
}

function leaveSearch() {
  panelOpen.value = false;
  searchOpen.value = false;
  searchInput.value = activeSearch.value;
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
  panelOpen.value = false;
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

.unroll { animation: unroll 0.2s ease-out; }
@keyframes unroll { from { width: 2rem; opacity: 0.4; } }
@media (prefers-reduced-motion: reduce) { .unroll { animation: none; } }

</style>
