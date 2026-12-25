<template>
  <!-- Design-system course card: a pastel header keyed to the course's theme
       (date pill, author, title, theme glyph, tags) over a white footer with the
       duration and a Details action. The whole card is the link; the footer
       button sits above it. Previewed at /design-system. -->
  <article
    class="group relative shrink-0 flex flex-col rounded-card bg-default dark:bg-elevated shadow-card hover:shadow-card-hover transition overflow-hidden"
  >
    <div class="grow p-5 flex flex-col gap-4" :style="{ backgroundColor: ts.bg }">
      <div class="flex items-center justify-between">
        <DsTag class="bg-white text-ink">{{ dateLabel }}</DsTag>
        <CatalogBookmarkButton :course="course" class="relative z-10" />
      </div>

      <div class="flex items-start justify-between gap-3">
        <div class="min-w-0">
          <p class="text-sm font-semibold" :style="{ color: ts.ink }">{{ authorName }}</p>
          <h3 class="text-2xl font-extrabold leading-tight mt-0.5 text-ink">
            <NuxtLink :to="detailLink" class="after:absolute after:inset-0">{{ course.title }}</NuxtLink>
          </h3>
        </div>
        <span class="grid place-items-center size-12 rounded-full bg-white shrink-0">
          <Icon :name="ts.icon" class="size-6" :style="{ color: ts.ink }" />
        </span>
      </div>

      <CatalogCardTags :course="course" />
    </div>

    <div class="flex items-center justify-between p-5">
      <div>
        <p class="text-base font-extrabold">{{ formatDuration(course.duration) }}</p>
        <p class="text-sm text-muted">{{ subtitle }}</p>
      </div>
      <DsButton :to="detailLink" color="neutral" variant="solid" class="relative z-10">
        {{ $t('catalog.course.details') }}
      </DsButton>
    </div>
    <!-- What a page adds of its own (progress, resume…). -->
    <div v-if="$slots.default" class="relative z-10 flex flex-col gap-3 px-5 pb-5"><slot /></div>
  </article>
</template>

<script setup lang="ts">
import type { CourseCard } from '#shared/types/school';

const props = defineProps<{ course: CourseCard }>();
const { t, locale } = useI18n();
const localePath = useLocalePath();

const ts = computed(() => courseStyle(props.course));
const authorName = computed(() => props.course.author.name || props.course.author.username);
const detailLink = computed(() => localePath(`/catalog/course/${props.course.slug}`));

const dateLabel = computed(() => {
  const iso = props.course.published_at ?? props.course.created;
  return iso ? new Date(iso).toLocaleDateString(locale.value, { day: 'numeric', month: 'short', year: 'numeric' }) : '';
});

const subtitle = computed(() => {
  if (props.course.type === 'cursus') return t('catalog.type.cursus');
  if (props.course.type === 'live') return t('catalog.type.live');
  return t('catalog.meta.students', props.course.stats.learners);
});
</script>
