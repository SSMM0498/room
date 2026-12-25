<script setup lang="ts">
import type { CatalogSections } from '~~/server/api/catalog/sections.get';
import type { CourseCard } from '#shared/types/school';

definePageMeta({
  alias: ["/"],
  name: "home",
});

const { t, locale } = useI18n();
const localePath = useLocalePath();
useHead({ title: () => t('home.title') });

const [{ data: sections }, { data: products }] = await Promise.all([
  useFetch<CatalogSections>('/api/catalog/sections', { key: 'home-sections' }),
  useProducts(),
]);
const kits = computed(() => products.value.filter(product => product.category === 'kit').slice(0, 3));

// The featured card at the top-right of the hero.
const hero = computed<CourseCard | null>(() => sections.value?.featured[0] ?? sections.value?.latest[0] ?? null);
const heroTheme = computed(() => hero.value ? courseStyle(hero.value) : themeStyle(''));
const watchHref = computed(() => (hero.value ? localePath(`/catalog/course/${hero.value.slug}`) : localePath('/catalog')));

// A few author avatars for the promo card.
const avatars = computed(() => (sections.value?.featured ?? []).slice(0, 3).map(c => c.author));

// Each section shows at most two cards on the home.
interface Column { key: string; title: string; courses: CourseCard[]; to?: string }
const columns = computed<Column[]>(() => {
  const s = sections.value;
  if (!s) return [];
  const out: Column[] = [];
  if (s.featured.length) out.push({ key: 'featured', title: t('catalog.sections.featured'), courses: s.featured.slice(0, 2) });
  if (s.latest.length) out.push({ key: 'latest', title: t('catalog.sections.latest'), courses: s.latest.slice(0, 2) });
  for (const shelf of s.shelves) {
    if (shelf.courses.length) out.push({ key: `t-${shelf.theme.id}`, title: themeName(shelf.theme, locale.value), courses: shelf.courses.slice(0, 2), to: localePath(`/catalog/theme/${shelf.theme.slug}`) });
  }
  return out;
});

const hasPinned = computed(() => columns.value.length > 1 && columns.value[0]?.key === 'featured');

// The arrows move the row of sections by one screenful (beside the pinned one), and stop at both ends.
const row = useTemplateRef<HTMLElement>('row');
const atStart = ref(true);
const atEnd = ref(false);
function updateEdges() {
  const el = row.value;
  if (!el) return;
  atStart.value = el.scrollLeft <= 1;
  atEnd.value = el.scrollLeft + el.clientWidth >= el.scrollWidth - 1;
}
function scrollSections(direction: 1 | -1) {
  const el = row.value;
  if (!el) return;
  const room = el.clientWidth - Number.parseFloat(getComputedStyle(el).scrollPaddingLeft);
  el.scrollBy({ left: direction * room * 0.9, behavior: 'smooth' });
}
onMounted(() => {
  updateEdges();
  window.addEventListener('resize', updateEdges);
});
onBeforeUnmount(() => window.removeEventListener('resize', updateEdges));
</script>

<template>
  <!-- Home — an editorial landing (hero with two cards, one row of sections with
       two course cards each, a community band and a call-to-action), on the design system. -->
  <div class="home-ds w-full">
    <div class="mx-auto max-w-[1200px] w-full px-5 md:px-8 py-10">

      <!-- HERO -->
      <h1 class="text-4xl md:text-5xl font-extrabold tracking-tight max-w-3xl leading-[1.05]">
        {{ $t('home.ds.headlineA') }}<span class="text-primary">{{ $t('home.ds.headlineB') }}</span>{{ $t('home.ds.headlineC') }}
      </h1>
      <div class="mt-5 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm font-medium text-muted">
        <span>{{ $t('home.ds.point1') }}</span>
        <span class="size-1 rounded-full bg-accented"></span>
        <span>{{ $t('home.ds.point2') }}</span>
        <span class="size-1 rounded-full bg-accented"></span>
        <span>{{ $t('home.ds.point3') }}</span>
      </div>

      <div class="mt-6 grid grid-cols-1 lg:grid-cols-2 gap-5">
        <!-- Left: primary promo -->
        <div class="rounded-card bg-primary text-white p-8 flex flex-col justify-between min-h-[360px] relative overflow-hidden">
          <div class="absolute inset-0 opacity-15" style="background-image:repeating-linear-gradient(90deg,#fff 0 2px,transparent 2px 15px)"></div>
          <div class="relative">
            <p class="text-white/70 text-sm font-semibold">{{ $t('home.ds.brand') }}</p>
            <p class="text-3xl font-extrabold leading-snug mt-4 max-w-sm">{{ $t('home.ds.promo') }}</p>
            <p class="text-white/85 mt-3 max-w-sm">{{ $t('home.ds.promoText') }}</p>
            <div class="flex flex-wrap gap-3 mt-6">
              <DsButton :to="localePath('/catalog')" class="bg-white text-ink">{{ $t('home.ds.startBuilding') }}</DsButton>
              <DsButton :to="localePath('/about')" variant="outline" class="border-white/60 text-white hover:bg-white/10">{{ $t('home.ds.learnMore') }}</DsButton>
            </div>
          </div>
          <div class="relative flex items-center gap-3 mt-8">
            <div class="flex -space-x-2">
              <DsAvatar
                v-for="(a, i) in avatars"
                :key="i"
                :face="a.face"
                :alt="a.username"
                size="sm"
                class="ring-2 ring-primary"
              />
            </div>
            <p class="text-sm text-white/85">{{ $t('home.ds.promoStat') }}</p>
          </div>
        </div>

        <!-- Right: featured course, as a player card -->
        <NuxtLink
          v-if="hero"
          :to="watchHref"
          class="rounded-card bg-ink dark:bg-elevated text-white p-6 flex flex-col gap-5 min-h-[360px] group"
        >
          <p class="text-white/50 text-sm font-semibold">{{ $t('home.ds.featuredEyebrow') }}</p>
          <div class="flex-1 rounded-2xl grid place-items-center relative overflow-hidden" :style="{ backgroundColor: heroTheme.bg }">
            <span class="relative grid place-items-center size-20 rounded-full bg-white/80 group-hover:scale-105 transition">
              <Icon :name="heroTheme.icon" class="size-10" :style="{ color: heroTheme.ink }" />
            </span>
          </div>
          <div class="flex items-center gap-4 rounded-2xl bg-white/10 px-4 py-3">
            <span class="grid place-items-center size-11 rounded-full bg-white text-ink shrink-0">
              <Icon name="i-ri-play-fill" class="size-5" />
            </span>
            <div class="min-w-0 flex-1">
              <p class="font-bold truncate">{{ hero.title }}</p>
              <p class="text-white/50 text-sm truncate">
                {{ hero.author.name || hero.author.username }} · {{ formatDuration(hero.duration) }}
              </p>
            </div>
            <Icon name="i-ri-skip-back-mini-fill" class="size-5 text-white/60 shrink-0" />
            <Icon name="i-ri-skip-forward-mini-fill" class="size-5 text-white/60 shrink-0" />
          </div>
        </NuxtLink>
      </div>

      <!-- COURSES -->
      <div class="mt-16">
        <p class="text-primary text-sm font-bold uppercase tracking-wide">{{ $t('home.ds.coursesEyebrow') }}</p>
        <div class="mt-2 flex items-end justify-between flex-wrap gap-4">
          <h2 class="text-3xl md:text-4xl font-extrabold tracking-tight max-w-md leading-tight">{{ $t('home.ds.coursesTitle') }}</h2>
          <div class="flex flex-wrap gap-2">
            <DsChip :to="localePath('/catalog')" active>{{ $t('catalog.ds.all') }}</DsChip>
            <DsChip
              v-for="shelf in sections?.shelves ?? []"
              :key="shelf.theme.id"
              :to="localePath(`/catalog/theme/${shelf.theme.slug}`)"
            >
              {{ themeName(shelf.theme, locale) }}
            </DsChip>
          </div>
        </div>
      </div>

      <!-- Sections side by side on one row that scrolls sideways, two cards each.
           The rows are shared (subgrid), so the cards line up between sections. -->
      <div class="mt-8 flex justify-end gap-2">
        <DsButton
          color="neutral" variant="outline" size="sm" icon="i-ri-arrow-left-line"
          :aria-label="$t('home.ds.previousSections')" :disabled="atStart" @click="scrollSections(-1)" />
        <DsButton
          color="neutral" variant="outline" size="sm" icon="i-ri-arrow-right-line"
          :aria-label="$t('home.ds.nextSections')" :disabled="atEnd" @click="scrollSections(1)" />
      </div>
      <div
        ref="row"
        :class="{ 'md:scroll-pl-[406px]': hasPinned }"
        class="sections-row no-scrollbar -mx-5 md:-mx-8 px-5 md:px-8 scroll-px-5 md:scroll-px-8 pt-4 pb-8 grid grid-flow-col grid-rows-[auto_auto_auto] auto-cols-[min(85%,350px)] gap-x-6 gap-y-4 overflow-x-auto snap-x snap-proximity"
        @scroll.passive="updateEdges"
      >
        <!-- The featured section stays in place while the others go under it (not on a
             phone, where it would leave no room). Its background reaches the edge of the row. -->
        <section
          v-for="col in columns" :key="col.key" class="isolate row-span-3 grid grid-rows-subgrid min-w-0 snap-start"
          :class="{ 'md:sticky md:-left-8 md:z-10 md:snap-align-none md:bg-default md:-ml-8 md:pl-8 md:-mr-6 md:pr-6 md:-mt-4 md:pt-4 md:-mb-8 md:pb-8': hasPinned && col.key === 'featured' }"
        >
          <div class="flex items-center justify-between gap-3">
            <h3 class="text-xl font-extrabold truncate" :title="col.title"><span class="text-primary">#</span>{{ col.title }}</h3>
            <NuxtLink v-if="col.to" :to="col.to" class="shrink-0 text-sm font-semibold text-muted hover:text-default">{{ $t('catalog.ds.seeAll') }}</NuxtLink>
          </div>
          <CatalogCourseCardDS v-for="course in col.courses" :key="col.key + course.id" :course="course" />
        </section>
      </div>

      <!-- SHOP -->
      <section v-if="kits.length" class="mt-6 mb-16">
        <p class="text-primary text-sm font-bold uppercase tracking-wide">{{ $t('shop.home.eyebrow') }}</p>
        <div class="mt-2 flex items-end justify-between flex-wrap gap-4">
          <h2 class="text-3xl md:text-4xl font-extrabold tracking-tight max-w-md leading-tight">{{ $t('shop.home.title') }}</h2>
          <DsButton :to="localePath('/shop')" variant="outline" color="neutral">{{ $t('shop.home.all') }}</DsButton>
        </div>
        <div class="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          <ShopProductCard v-for="product in kits" :key="product.id" :product="product" />
        </div>
      </section>

      <!-- COMMUNITY -->
      <section class="mt-6 grid grid-cols-1 lg:grid-cols-2 gap-8 items-center">
        <div class="rounded-card min-h-[320px] grid place-items-center relative overflow-hidden" :style="{ backgroundColor: themeStyle('sound').bg }">
          <div class="absolute inset-0 opacity-10" style="background-image:linear-gradient(#0d0d0f 1px,transparent 1px),linear-gradient(90deg,#0d0d0f 1px,transparent 1px);background-size:30px 30px"></div>
          <Icon name="i-ri-mic-2-line" class="relative size-24" :style="{ color: themeStyle('sound').ink }" />
        </div>
        <div>
          <p class="text-primary text-sm font-bold uppercase tracking-wide">{{ $t('home.ds.communityEyebrow') }}</p>
          <h2 class="text-3xl md:text-4xl font-extrabold tracking-tight mt-2 leading-tight">{{ $t('home.community.title') }}</h2>
          <p class="text-muted mt-3 max-w-md">{{ $t('home.community.subtitle') }}</p>
          <div class="flex flex-wrap gap-3 mt-6">
            <DsButton :to="localePath({ path: '/catalog', query: { shelf: 'community' } })" size="lg">{{ $t('home.community.browse') }}</DsButton>
            <DsButton :to="localePath('/publish')" variant="outline" color="neutral" size="lg">{{ $t('home.community.publish') }}</DsButton>
          </div>
        </div>
      </section>

      <!-- CTA -->
      <section class="mt-10 rounded-card bg-primary text-white p-10 md:p-12 relative overflow-hidden">
        <div class="absolute inset-0 opacity-15" style="background-image:repeating-linear-gradient(90deg,#fff 0 2px,transparent 2px 15px)"></div>
        <div class="relative flex flex-col md:flex-row md:items-center md:justify-between gap-6">
          <div>
            <h2 class="text-3xl md:text-4xl font-extrabold tracking-tight max-w-md leading-tight">{{ $t('home.ds.ctaTitle') }}</h2>
            <p class="text-white/85 mt-3 max-w-md">{{ $t('home.ds.ctaText') }}</p>
          </div>
          <DsButton :to="localePath('/catalog')" size="xl" class="bg-white text-ink">
            {{ $t('home.ds.startBuilding') }}
          </DsButton>
        </div>
      </section>
    </div>
  </div>
</template>
