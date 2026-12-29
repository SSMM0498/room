<template>
  <!-- Design-system course card: a pastel header keyed to the course's theme
       (date pill, title, duration, theme glyph, tags) over a white footer with the
       author and a Details action. The whole card is the link; the footer
       button sits above it. Previewed at /design-system. -->
  <article
    class="group relative shrink-0 flex flex-col rounded-card bg-default dark:bg-elevated shadow-card hover:shadow-card-hover transition overflow-hidden"
  >
    <div class="grow p-5 flex flex-col gap-4" :style="{ backgroundColor: ts.bg }">
      <div class="flex items-center justify-between">
        <DsTag class="bg-white text-ink">{{ dateLabel }}</DsTag>
        <div class="flex items-center gap-2">
          <DsTag v-if="course.type === 'live'" class="bg-white text-ink" icon="i-ri-history-line">{{ $t('catalog.type.live') }}</DsTag>
          <CatalogBookmarkButton :course="course" class="relative z-10" />
        </div>
      </div>

      <div class="flex items-start justify-between gap-3">
        <div class="min-w-0">
          <h3 class="text-2xl font-extrabold leading-tight text-ink">
            <NuxtLink :to="detailLink" class="after:absolute after:inset-0">{{ course.title }}</NuxtLink>
          </h3>
          <p v-if="course.duration" class="flex items-center gap-1.5 mt-1.5 text-sm font-semibold" :style="{ color: ts.ink }">
            <Icon name="i-ri-time-line" class="size-4" />{{ formatDuration(course.duration) }}
          </p>
        </div>
        <span class="grid place-items-center size-12 rounded-full bg-white shrink-0">
          <Icon :name="ts.icon" class="size-6" :style="{ color: ts.ink }" />
        </span>
      </div>

      <CatalogCardTags :course="course" />
    </div>

    <!-- The progress sits on the seam between the header and the footer. -->
    <CatalogProgressSeam v-if="progress != null" :value="progress" :max="progressMax" />

    <div class="flex items-center justify-between gap-3 p-5">
      <CatalogCourseAuthor :course="course" />
      <DsButton :to="detailLink" color="neutral" variant="solid" class="relative z-10 shrink-0">
        {{ $t('catalog.course.details') }}
      </DsButton>
    </div>
    <!-- What a page adds of its own (progress, resume…). -->
    <div v-if="$slots.default" class="relative z-10 flex flex-col gap-3 px-5 pb-5"><slot /></div>
  </article>
</template>

<script setup lang="ts">
import type { CourseCard } from '#shared/types/school';

const props = defineProps<{ course: CourseCard; progress?: number; progressMax?: number }>();
const { locale } = useI18n();
const localePath = useLocalePath();

const ts = computed(() => courseStyle(props.course));
const detailLink = computed(() => localePath(`/catalog/course/${props.course.slug}`));

const dateLabel = computed(() => {
  const iso = props.course.published_at ?? props.course.created;
  return iso ? new Date(iso).toLocaleDateString(locale.value, { day: 'numeric', month: 'short', year: 'numeric' }) : '';
});
</script>
