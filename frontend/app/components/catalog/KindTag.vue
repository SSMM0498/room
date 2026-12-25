<template>
  <!-- Says which shelf a course comes from. Solid, so it stands out from the
       other tags and reads on every pastel header. -->
  <DsTag
    variant="solid"
    :class="kind === 'tutorial' ? 'bg-white text-ink ring-1 ring-ink/15' : undefined"
    :icon="kind === 'course' ? 'i-ri-graduation-cap-line' : 'i-ri-group-line'"
  >{{ kind === 'course' ? $t('catalog.shelves.official') : $t('catalog.shelves.community') }}</DsTag>
</template>

<script setup lang="ts">
import type { CourseKind } from '#shared/types/school';

defineProps<{ kind: CourseKind }>();
</script>
