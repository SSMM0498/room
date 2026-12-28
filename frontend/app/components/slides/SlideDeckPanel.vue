<template>
  <!-- The slides of the author. What they do here is not recorded: a course shows the slides, not how they are chosen. -->
  <aside class="absolute z-45 w-80 flex flex-col pointer-events-auto" :class="WORKSHOP_ISLAND" :aria-label="$t('slides.title')" data-testid="slides-panel" @dragover.prevent="over = true" @dragleave="over = false" @drop.prevent="onDrop">
    <header class="shrink-0 h-11 pl-4 pr-1.5 flex items-center gap-1 text-sm">
      <h2 class="font-bold">{{ $t('slides.title') }}</h2>
      <span v-if="slides.length > 0" class="text-xs font-semibold text-muted">{{ slides.length }}</span>
      <span class="flex-1" />
      <DsMenu v-if="slides.length > 0" :items="more">
        <DsButton size="sm" variant="ghost" color="neutral" icon="i-ri-more-fill" :aria-label="$t('slides.more')" :title="$t('slides.more')" />
      </DsMenu>
      <DsButton size="sm" variant="ghost" color="neutral" icon="i-ri-close-line" :aria-label="$t('slides.close_list')" :title="$t('slides.close_list')" @click="emit('close')" />
    </header>

    <div class="flex-1 min-h-0 overflow-y-auto px-3 pb-3 space-y-2">
      <div v-if="slides.length === 0" class="py-6 px-3 text-center space-y-2" data-testid="slides-empty">
        <p class="font-bold">{{ $t('slides.empty_title') }}</p>
        <p class="text-sm text-muted">{{ $t('slides.empty_text') }}</p>
      </div>
      <div v-for="(slide, index) in slides" :key="slide.id" class="group relative" data-testid="slides-item">
        <button
          type="button" class="block w-full rounded-2xl p-1.5 text-left outline-none transition-colors hover:bg-elevated focus-visible:ring-3 focus-visible:ring-primary/35"
          :class="slide.id === shown && 'bg-elevated ring-2 ring-primary'" :aria-current="slide.id === shown" @click="emit('open', slide.id)"
        >
          <!-- With all its steps: what the slide holds, at a glance. -->
          <slides-slide-view :slide="slide" :step="stepCount(slide)" class="rounded-xl border border-default pointer-events-none" />
          <span class="block px-1.5 pt-1.5 text-xs font-semibold truncate"><span class="text-muted">{{ index + 1 }}</span> {{ slide.title }}</span>
        </button>
        <div class="absolute right-3 top-3 flex rounded-pill bg-default shadow-card border border-default opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
          <DsButton size="xs" variant="ghost" color="neutral" icon="i-ri-arrow-up-s-line" :disabled="index === 0" :aria-label="$t('slides.up')" :title="$t('slides.up')" @click="emit('move', slide.id, -1)" />
          <DsButton size="xs" variant="ghost" color="neutral" icon="i-ri-arrow-down-s-line" :disabled="index === slides.length - 1" :aria-label="$t('slides.down')" :title="$t('slides.down')" @click="emit('move', slide.id, 1)" />
          <DsButton size="xs" variant="ghost" color="neutral" icon="i-ri-delete-bin-line" :aria-label="$t('slides.remove')" :title="$t('slides.remove')" data-testid="slides-remove" @click="emit('remove', slide.id)" />
        </div>
      </div>
    </div>

    <div class="shrink-0 p-3 border-t border-default space-y-2">
      <DsButton block size="sm" icon="i-ri-upload-2-line" :loading="importing" data-testid="slides-import" @click="input?.click()">{{ $t('slides.import') }}</DsButton>
      <p class="text-[11px] text-muted text-center">{{ $t(over ? 'slides.drop' : 'slides.import_help') }}</p>
      <input ref="input" type="file" multiple accept=".html,.htm,text/html,image/*" class="hidden" data-testid="slides-file" @change="onChosen">
    </div>
  </aside>
</template>

<script setup lang="ts">
import { type Slide, stepCount } from '~/lib/slides/format';

defineProps<{ slides: Slide[]; shown: string | null; importing: boolean }>();
const emit = defineEmits<{ open: [id: string]; move: [id: string, by: 1 | -1]; remove: [id: string]; files: [files: File[]]; download: []; clear: []; close: [] }>();
const { t } = useI18n();
const input = ref<HTMLInputElement | null>(null);
const over = ref(false);
const more = computed(() => [[
  { label: t('slides.download'), icon: 'i-ri-download-2-line', onSelect: () => emit('download') },
  { label: t('slides.clear'), icon: 'i-ri-delete-bin-line', onSelect: () => emit('clear') },
]]);

function onChosen(event: Event) {
  const field = event.target as HTMLInputElement;
  const files = Array.from(field.files ?? []);
  field.value = '';
  if (files.length > 0) emit('files', files);
}
function onDrop(event: DragEvent) {
  over.value = false;
  const files = Array.from(event.dataTransfer?.files ?? []);
  if (files.length > 0) emit('files', files);
}
</script>
