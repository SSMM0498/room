<template>
  <!-- An empty list with three things to go on with, chosen by what the list is about. -->
  <DsEmpty :text="text" :icon="icon" :cards="cards" :pending="pending">
    <slot />
    <template #picture="{ card }">
      <CreateArt v-if="pictures[card.id]?.art" :type="pictures[card.id]!.art!" class="size-full" />
      <ShopPicture v-else-if="pictures[card.id]?.product" :product="pictures[card.id]!.product!" class="h-full max-w-full p-2" />
      <DsAvatar v-else-if="pictures[card.id]?.author" :face="pictures[card.id]!.author!.face" :alt="card.title" size="md" />
      <Icon v-else :name="card.icon ?? icon" class="size-9" />
    </template>
  </DsEmpty>
</template>

<script setup lang="ts">
import type { CourseCard, Page, PublicUser } from '#shared/types/school';
import type { Product } from '#shared/types/shop';
import type { CreateType } from '~/utils/create';
import type { DsEmptyCard } from '~/utils/ds';

type About = 'creations' | 'circuit' | 'model' | 'tutorial' | 'path' | 'live' | 'courses' | 'authors' | 'montages' | 'products';
/** A card and what is drawn on it: a scene of the page "Create", a part or a product, the face of an author. */
type Idea = DsEmptyCard & { art?: CreateType; product?: Pick<Product, 'category' | 'part' | 'contents'>; author?: PublicUser };

const { about } = defineProps<{ about: About; text: string; icon: string }>();
const { t, locale } = useI18n();
const localePath = useLocalePath();
const user = useAuthUser();

const pastel = (seed: string) => { const { bg, ink } = themeStyle(seed); return { bg, ink }; };
const scene = (type: CreateType): Idea => ({
  id: type, art: type, bg: 'var(--color-primary)', ink: 'white', title: t(`community.create.types.${type}.title`), text: t(`community.create.types.${type}.text`),
  to: localePath(type === 'circuit' ? '/arduino' : type === 'model' ? '/design' : `/publish?type=${type}`),
});
/** Drawn with a part of the workshop. */
const withPart = (id: string, part: string, title: string, text: string, to: string): Idea => ({ id, title, text, to: localePath(to), ...pastel(part), product: { category: 'component', part, contents: [] } });
const idea = (type: 'model' | 'tutorial' | 'path' | 'live', key: string, part: string, query = ''): Idea => {
  const title = t(`catalog.ideas.${type}.${key}.title`);
  return withPart(key, part, title, t(`catalog.ideas.${type}.${key}.text`), type === 'model' ? `/design?parts=${part}` : `/publish?type=${type}&title=${encodeURIComponent(title)}${query}`);
};

async function examples(): Promise<Idea[]> {
  const { ARDUINO_EXAMPLES } = await import('~/lib/arduino/examples');
  const fr = locale.value === 'fr';
  return ([['ex-01-blink', 'led'], ['ex-11-hcsr04', 'hc-sr04'], ['ex-12-lcd-i2c', 'lcd-1602-i2c']] as const).flatMap(([id, part]) => {
    const one = ARDUINO_EXAMPLES.find(example => example.id === id);
    return one ? [withPart(id, part, (fr ? one.titleFr : one.titleEn).replace(/^\d+ · /, ''), fr ? one.descFr : one.descEn, `/arduino?example=${id}`)] : [];
  });
}
const popular = async () => (await $fetch<Page<CourseCard>>('/api/courses', { query: { sort: 'popular', perPage: 24 } })).items;
const ofCourse = (course: CourseCard): Idea => {
  const { bg, ink, icon } = courseStyle(course);
  return { id: course.id, title: course.title, text: course.description || (course.author ? `@${course.author.username}` : ''), bg, ink, icon, to: localePath(`/catalog/course/${course.slug}`) };
};

const FIND: Record<About, () => Idea[] | Promise<Idea[]>> = {
  creations: () => (['circuit', 'tutorial', 'live'] as const).map(scene),
  circuit: examples,
  model: () => [idea('model', 'servo', 'servo'), idea('model', 'uno', 'arduino-uno'), idea('model', 'screen', 'lcd-1602-i2c')],
  tutorial: () => [idea('tutorial', 'led', 'led'), idea('tutorial', 'distance', 'hc-sr04'), idea('tutorial', 'message', 'lcd-1602-i2c')],
  path: () => [idea('path', 'sensors', 'hc-sr04'), idea('path', 'first', 'arduino-uno'), idea('path', 'robots', 'servo')],
  live: () => [idea('live', 'lights', 'led'), idea('live', 'questions', 'potentiometer'), idea('live', 'box', 'buzzer', '&workshop=design')],
  courses: async () => (await popular()).map(ofCourse),
  authors: async () => {
    const authors = new Map((await popular()).flatMap(course => (course.author && course.author.id !== user.value?.id ? [[course.author.id, course.author] as const] : [])));
    return [...authors.values()].map(author => ({
      id: author.id, author, title: author.name || author.username, text: `@${author.username}`, ...pastel(author.username), to: localePath(`/profile/${author.username}`),
    }));
  },
  montages: async () => (await useMontages().community({})).items.map(one => ({
    id: one.id, title: one.title, text: one.description || `@${one.owner.username}`, icon: workshopIcon(one.workshop), ...pastel(one.themes[0]?.slug ?? one.title), to: localePath(`/circuit/${one.id}`),
  })),
  products: async () => (await $fetch<Product[]>('/api/shop/products')).filter(one => one.stock > 0).sort((a, b) => Number(b.category === 'kit') - Number(a.category === 'kit')).map(one => ({
    id: one.id, product: one, title: productName(one, locale.value), text: formatPrice(one.price, locale.value), bg: COURSE_COLOR_STYLES[one.color].bg, ink: COURSE_COLOR_STYLES[one.color].ink, to: localePath(`/shop/${one.slug}`),
  })),
};

/** Always three: what is missing, or could not be read, is made up with these. */
async function find(): Promise<Idea[]> {
  const found = await Promise.resolve(FIND[about]()).catch(() => []);
  if (found.length >= 3) return found.slice(0, 3);
  const rest = about === 'montages' ? await examples() : about === 'authors' ? [...await FIND.courses(), ...(['tutorial', 'live'] as const).map(scene)] : (['circuit', 'model', 'tutorial'] as const).map(scene);
  return [...found, ...rest].slice(0, 3);
}
const cards = ref<Idea[]>([]);
const pending = ref(true);
const pictures = computed(() => Object.fromEntries(cards.value.map(card => [card.id, card])));
let turn = 0;
watch([() => about, locale], async () => {
  const mine = ++turn;
  const found = await find();
  if (mine !== turn) return;
  cards.value = found;
  pending.value = false;
}, { immediate: import.meta.client });
</script>
