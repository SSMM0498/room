<template>
  <workshop-island v-model:folded="folded" :title="fr ? 'Chapitres' : 'Chapters'" data-testid="workshop-chapters">
    <ol class="overflow-y-auto px-2 pb-2 text-sm">
      <li v-for="(chapter, index) in chapters" :key="index">
        <button
          type="button" class="w-full flex items-center gap-2 px-2.5 py-2 rounded-2xl text-left font-semibold cursor-pointer outline-none focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-primary/35"
          :class="index === current ? 'bg-primary/12 text-primary-ink' : 'hover:bg-elevated'" :aria-current="index === current || undefined" @click="emit('seek', chapter.t)"
        >
          <Icon :name="index < current ? 'i-ri-check-line' : index === current ? 'i-ri-play-fill' : 'i-ri-flag-line'" class="size-4 shrink-0" />
          <span class="flex-1 min-w-0 truncate" :title="chapter.title">{{ chapter.title }}</span>
          <span class="font-mono text-xs font-normal text-muted">{{ clock(chapter.t) }}</span>
        </button>
      </li>
    </ol>
  </workshop-island>
</template>

<script setup lang="ts">
/** The chapters of the course being watched, beside the workbench. */
const props = defineProps<{ chapters: Array<{ t: number; title: string }>; time: number; locale: 'fr' | 'en' }>();
const emit = defineEmits<{ seek: [t: number] }>();
const folded = defineModel<boolean>('folded', { default: false });

const fr = computed(() => props.locale === 'fr');
const current = computed(() => props.chapters.findLastIndex(chapter => chapter.t <= props.time));
const clock = (ms: number) => {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
};
</script>
