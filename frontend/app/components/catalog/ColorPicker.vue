<template>
  <!-- The colour of a course card. Until one is picked, the colour of the theme is marked. -->
  <div role="radiogroup" :aria-label="label ?? $t('community.fields.color')" class="flex flex-wrap gap-2.5">
    <label
      v-for="color in COURSE_COLORS" :key="color" :title="$t(`community.colors.${color}`)"
      class="relative grid place-items-center size-10 rounded-full cursor-pointer transition hover:scale-110 has-checked:ring-2 has-checked:ring-offset-2 ring-offset-(--ds-bg) has-focus-visible:ring-3"
      :style="{ backgroundColor: COURSE_COLOR_STYLES[color].bg, color: COURSE_COLOR_STYLES[color].ink, '--tw-ring-color': COURSE_COLOR_STYLES[color].ink }"
    >
      <input type="radio" class="absolute inset-0 opacity-0 cursor-pointer" :name="name" :value="color" :checked="color === shown" :aria-label="$t(`community.colors.${color}`)" @change="model = color">
      <Icon v-if="color === shown" name="i-ri-check-line" class="size-5" />
    </label>
  </div>
</template>

<script setup lang="ts">
import { COURSE_COLORS, type CourseColor } from '#shared/types/school';

const props = defineProps<{ fallback: CourseColor; label?: string }>();
const model = defineModel<CourseColor | null>({ required: true });
const name = useId();
const shown = computed(() => model.value ?? props.fallback);
</script>
