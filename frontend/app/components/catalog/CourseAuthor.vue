<template>
  <!-- Who made a course, at the bottom left of its card. `opened`: on the pastel
       of the open card or of the page, where the name leads to the profile. -->
  <div class="flex items-center gap-2.5 min-w-0">
    <DsAvatar :face="course.author.face" :alt="course.author.username" :size="opened ? 'md' : 'sm'" />
    <div class="min-w-0">
      <NuxtLink v-if="opened" :to="localePath(`/profile/${course.author.username}`)" class="block text-base font-extrabold truncate text-ink hover:underline">{{ name }}</NuxtLink>
      <p v-else class="text-base font-extrabold truncate">{{ name }}</p>
      <p class="text-sm truncate" :class="opened ? 'text-ink/70' : 'text-muted'">{{ subtitle }}</p>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { CourseCard } from '#shared/types/school';

const props = defineProps<{ course: CourseCard; opened?: boolean }>();
const { t } = useI18n();
const localePath = useLocalePath();
const name = computed(() => props.course.author.name || props.course.author.username);
// Opened, a replay has its own tag: the learners are said for every course.
const subtitle = computed(() => (props.course.type === 'live' && !props.opened
  ? t('catalog.type.live')
  : t('catalog.meta.students', props.course.stats.learners)));
</script>
