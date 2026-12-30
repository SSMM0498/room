<template>
  <!-- The avatar of an account (ds/Avatar.vue) as a piece of a drawing: `x`, `y` and `size` are those of its tile. -->
  <g :transform="`translate(${x} ${y}) scale(${size / 40})`" :color="tile.ink" fill="none" stroke-linecap="round" stroke-linejoin="round">
    <rect width="40" height="40" rx="12.8" :fill="tile.bg" stroke="none" />
    <g stroke="currentColor" stroke-width="2.8">
      <path v-if="LINES[face.eyes]" :d="LINES[face.eyes]" />
      <template v-for="[at, r] in RINGS[face.eyes] ?? []" :key="at">
        <circle :cx="at" cy="17" :r="r" /><circle :cx="at" cy="17" :r="r > 4 ? 2.1 : 1.3" fill="currentColor" stroke="none" />
      </template>
    </g>
    <g stroke="#155dfc" stroke-width="2.9">
      <path v-if="face.mouth === 'smile'" d="M14 27.5q6 6.5 12 0" />
      <circle v-else-if="face.mouth === 'round'" cx="20" cy="29.8" r="2.8" />
      <path v-else-if="face.mouth === 'cat'" d="M13.5 28l3.25 3.5 3.25-3.5 3.25 3.5 3.25-3.5" />
      <path v-else d="M15.5 29.500h9" stroke-linecap="butt" />
    </g>
  </g>
</template>

<script setup lang="ts">
import type { Face, FaceEyes } from '#shared/types/school';

const { face } = defineProps<{ face: Face; x: number; y: number; size: number }>();
const tile = computed(() => COURSE_COLOR_STYLES[face.color]);

const LINES: Partial<Record<FaceEyes, string>> = {
  happy: 'M7.5 19l5-5.5 5 5.5M22.5 19l5-5.5 5 5.5',
  calm: 'M7.5 18h10M22.5 18h10',
  wince: 'M8.5 12.5l7.5 4.7-7.5 4.7M31.5 12.5l-7.5 4.7 7.5 4.7',
  wink: 'M22.5 18h10',
};
const RINGS: Partial<Record<FaceEyes, [x: number, r: number][]>> = {
  open: [[12.5, 5.7], [27.5, 5.7]], odd: [[12.5, 6.6], [27.5, 3.8]], wink: [[12.5, 5.7]],
};
</script>
