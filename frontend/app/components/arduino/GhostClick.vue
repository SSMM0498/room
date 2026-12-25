<template>
  <!-- A click of the instructor's while a course is replayed: a ring that opens around the pointer. -->
  <circle :key="click" class="ghost-click" r="14" fill="none" stroke="#155dfc" stroke-width="3" data-testid="course-ghost-click" />
</template>

<script setup lang="ts">
/** `click` changes at each click, which plays the ring again. */
defineProps<{ click: number }>();
</script>

<style scoped>
.ghost-click { animation: ghost-click 0.5s ease-out forwards; }
@keyframes ghost-click {
  from { transform: scale(0.4); opacity: 1; }
  to { transform: scale(1.9); opacity: 0; }
}
@media (prefers-reduced-motion: reduce) {
  .ghost-click { animation: none; }
}
</style>
