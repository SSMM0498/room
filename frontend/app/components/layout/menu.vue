<template>
  <!-- The menu of a small screen, over the whole page: what the header and the footer have
       no room for. The notifications open inside it, in place of the rest. -->
  <DialogRoot v-model:open="open">
    <span class="relative" :class="props.class">
      <DialogTrigger as-child>
        <DsButton icon="i-ri-menu-line" color="neutral" variant="ghost" :aria-label="$t('header.open_menu')" data-testid="menu-open" />
      </DialogTrigger>
      <LayoutCount v-if="user && list.unread" class="sm:hidden" :count="list.unread" />
    </span>
    <DialogPortal>
      <DialogContent
        class="fixed inset-0 z-[70] flex flex-col bg-default text-default outline-none data-[state=open]:animate-ds-fade"
        :aria-describedby="undefined" data-testid="menu"
      >
        <header class="flex items-center gap-1 h-[60px] shrink-0 px-2 sm:px-3 border-b border-default">
          <DsButton v-if="reading" icon="i-ri-arrow-left-line" color="neutral" variant="ghost" :aria-label="$t('header.back')" @click="read(false)" />
          <DialogTitle class="grow text-xl font-bold" :class="{ 'pl-2': !reading }">{{ $t(reading ? 'notifications.title' : 'header.menu_title') }}</DialogTitle>
          <DialogClose as-child><DsButton icon="i-ri-close-line" color="neutral" variant="ghost" :aria-label="$t('ds.close')" /></DialogClose>
        </header>

        <div v-if="reading" class="grow overflow-y-auto pt-2 pb-6"><LayoutNotificationList @open="open = false" /></div>

        <div v-else class="grow overflow-y-auto flex flex-col gap-5 px-4 py-5">
          <div v-if="user" class="sm:hidden flex flex-col gap-2">
            <DsButton block size="lg" icon="i-ri-add-line" :to="localePath('/publish')" data-testid="menu-create" @click="open = false">{{ $t('header.create') }}</DsButton>
            <button type="button" :class="ROW" data-testid="menu-notifications" @click="read(true)">
              <Icon name="i-ri-notification-3-line" class="size-5 shrink-0 text-muted" />
              <span class="grow">{{ $t('notifications.title') }}</span>
              <DsTag v-if="list.unread" color="primary">{{ list.unread }}</DsTag>
              <Icon name="i-ri-arrow-right-s-line" class="size-5 shrink-0 text-muted" />
            </button>
          </div>
          <div v-else class="flex flex-col gap-2">
            <DsButton block size="lg" :to="localePath('/register')" @click="open = false">{{ $t('header.sign_up') }}</DsButton>
            <DsButton block size="lg" variant="outline" color="neutral" :to="localePath('/login')" @click="open = false">{{ $t('header.sign_in') }}</DsButton>
          </div>

          <nav class="flex flex-col" :aria-label="$t('header.menu_title')">
            <button v-if="filters" type="button" :class="ROW" data-testid="menu-filters" @click="showFilters">
              <Icon name="i-ri-equalizer-line" class="size-5 shrink-0 text-muted" />
              <span class="grow">{{ $t('catalog.filters.title') }}<template v-if="activeCount"> ({{ activeCount }})</template></span>
            </button>
            <NuxtLink v-for="link in links" :key="link.to" :to="link.to" :class="ROW" active-class="text-primary-ink" @click="open = false">
              <Icon :name="link.icon" class="size-5 shrink-0 text-muted" />{{ link.label }}
            </NuxtLink>
          </nav>

          <section class="mt-auto flex flex-col gap-2">
            <h2 class="text-sm font-semibold text-muted">{{ $t('header.theme') }}</h2>
            <div class="grid grid-cols-3 gap-2">
              <button
                v-for="mode in THEMES" :key="mode.value" type="button" :aria-pressed="colorMode.preference === mode.value"
                class="flex flex-col items-center gap-1.5 rounded-2xl px-1 py-3 text-xs font-semibold cursor-pointer transition outline-none focus-visible:ring-3 focus-visible:ring-primary/35"
                :class="colorMode.preference === mode.value ? 'bg-inverted text-inverted' : 'bg-elevated hover:bg-accented'"
                @click="colorMode.preference = mode.value"
              >
                <Icon :name="mode.icon" class="size-5" />{{ $t(mode.key) }}
              </button>
            </div>
          </section>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<script setup lang="ts">
import { DialogClose, DialogContent, DialogPortal, DialogRoot, DialogTitle, DialogTrigger } from 'reka-ui';
import type { DsClass } from '~/utils/ds';

/** `filters`: the page is the catalog, whose filters open from here. */
const props = defineProps<{ filters?: boolean; class?: DsClass }>();

const ROW = 'flex items-center gap-3 w-full rounded-xl px-3 py-3 text-base font-semibold text-left cursor-pointer outline-none hover:bg-elevated focus-visible:bg-elevated';
const THEMES = [
  { value: 'light', icon: 'i-ri-sun-line', key: 'header.light_mode' },
  { value: 'dark', icon: 'i-ri-moon-line', key: 'header.dark_mode' },
  { value: 'system', icon: 'i-ri-computer-line', key: 'header.system_mode' },
] as const;

const localePath = useLocalePath();
const route = useRoute();
const user = useAuthUser();
const colorMode = useColorMode();
const links = useSiteLinks();
const { list, look } = useNotifications();
const filtersOpen = useCatalogFiltersOpen();
const { activeCount } = useCourseFilters();

const open = ref(false);
/** The notifications are shown. */
const reading = ref(false);

function read(on: boolean) {
  reading.value = on;
  void look(on);
}

function showFilters() {
  filtersOpen.value = true;
  open.value = false;
  window.scrollTo({ top: 0 });
}

watch(open, (is) => { if (!is && reading.value) read(false); });
watch(() => route.fullPath, () => { open.value = false; });
// The window grew: the header has everything again.
const wide = useMediaQuery('(min-width: 1024px)');
watch(wide, (is) => { if (is) open.value = false; });
</script>
