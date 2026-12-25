<template>
  <header
    class="fixed left-0 top-0 z-50 w-full flex items-center gap-4 border-gray-200 dark:border-gray-800 border-b bg-default text-gray-900 dark:text-white px-3">
    <NuxtLink :to="localePath('/')" class="text-gray-900 dark:text-white text-3xl font-bold font-inter shrink-0">
      rOOm
    </NuxtLink>

    <!-- Search leaves the page: the catalog reads the text from ?q= -->
    <UInput
v-model="searchInput" icon="i-heroicons-magnifying-glass-20-solid" class="hidden md:block"
      :ui="{ base: 'rounded-[50px] min-w-[250px]' }" size="sm" variant="subtle" color="neutral"
      :placeholder="$t('header.search')" :aria-label="$t('header.search')" @keydown.enter="submitSearch" />

    <!-- On the catalog, the themes present as tags: clicking one scrolls its
         column into view (mirrors the board's "#section" headings). -->
    <nav
      v-if="isCatalogIndex && sectionTags.length"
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

    <div class="ml-auto flex items-center gap-1">
      <UPopover v-if="user && !user.verified">
        <UButton color="warning" variant="subtle" size="sm" icon="i-lucide-mail-warning">
          <span class="hidden lg:inline">{{ $t('header.verify.button') }}</span>
        </UButton>
        <template #content>
          <div class="p-4 w-80 space-y-3">
            <p class="font-medium">{{ $t('header.verify.title') }}</p>
            <p class="text-sm text-gray-600 dark:text-gray-300">{{ $t('header.verify.text', { email: user.email }) }}</p>
            <UButton size="sm" variant="outline" color="neutral" :loading="resending" @click="resend">
              {{ $t('header.verify.resend') }}
            </UButton>
          </div>
        </template>
      </UPopover>

      <layout-lang-switch />
      <layout-color-switch />

      <UDropdownMenu
v-if="user" arrow :items="menuItems" :content="{ align: 'end', side: 'bottom' }"
        :ui="{ content: 'w-64 p-1' }">
        <UButton variant="ghost" color="neutral" class="rounded-full p-0.5" :aria-label="$t('header.account_menu')">
          <UAvatar :src="user.avatar ?? undefined" :alt="user.username" />
        </UButton>
      </UDropdownMenu>
      <template v-else>
        <UButton variant="outline" color="neutral" :to="localePath('/login')">{{ $t('header.sign_in') }}</UButton>
        <UButton variant="solid" color="primary" :to="localePath('/register')" class="hidden sm:inline-flex">
          {{ $t('header.sign_up') }}
        </UButton>
      </template>
    </div>
  </header>
</template>

<script setup lang="ts">
import type { DropdownMenuItem } from '@nuxt/ui';
import type { CatalogSections } from '~~/server/api/catalog/sections.get';

const { t, locale } = useI18n();
const localePath = useLocalePath();
const route = useRoute();
const user = useAuthUser();
const { logout, resendVerification } = useAuth();
const toast = useToast();

const searchInput = ref('');

// The themes shown as header tags come from the same request as the board (same
// key, so it is not fetched twice), and only while the catalog index is open.
const isCatalogIndex = computed(() => route.path.replace(/\/+$/, '') === localePath('/catalog'));
const { data: sections, execute: loadSections } = useFetch<CatalogSections>('/api/catalog/sections', {
  key: 'catalog-sections',
  immediate: false,
});
watch(isCatalogIndex, (on) => { if (on && !sections.value) loadSections(); }, { immediate: true });

const sectionTags = computed(() =>
  (sections.value?.shelves ?? []).map(shelf => ({
    id: catalogColumnId(shelf.theme.slug),
    name: themeName(shelf.theme, locale.value),
  })));

function goToSection(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  el.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  // Flash the column once it is in view.
  el.classList.add('highlight');
  setTimeout(() => el.classList.remove('highlight'), 1200);
}

function submitSearch() {
  const q = searchInput.value.trim();
  navigateTo({ path: localePath('/catalog'), query: q ? { q } : {} });
}

const menuItems = computed<DropdownMenuItem[][]>(() => {
  if (!user.value) return [];
  const account: DropdownMenuItem[] = [
    { label: t('header.menu.my_courses'), icon: 'i-lucide-graduation-cap', to: localePath('/my-courses') },
    { label: t('header.menu.my_montages'), icon: 'i-lucide-cpu', to: localePath('/me/montages') },
    { label: t('header.menu.publish'), icon: 'i-lucide-upload', to: localePath('/publish') },
    { label: t('header.menu.my_contents'), icon: 'i-lucide-folder-open', to: localePath('/me/contents') },
  ];
  const settings: DropdownMenuItem[] = [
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

.no-scrollbar {
  scrollbar-width: none;
  -ms-overflow-style: none;
}
.no-scrollbar::-webkit-scrollbar {
  display: none;
}
</style>
