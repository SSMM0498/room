<template>
  <section
    class="flex flex-col min-h-0 min-w-0"
    :class="large
      ? ['absolute inset-0 z-37 lg:pt-19 lg:px-4 bg-page', course ? 'lg:pb-17' : 'lg:pb-4']
      : ['relative z-35 lg:shrink-0 pointer-events-auto', WORKSHOP_ISLAND]"
    :aria-label="$t('slides.slide_named', { title: slide.title })" data-testid="slide-panel" :data-large="large"
  >
    <div :class="large ? 'flex-1 min-h-0 grid place-items-center [container-type:size]' : 'contents'">
      <div :class="large ? 'relative w-[min(100cqw,177.78cqh)] overflow-hidden bg-default lg:rounded-card lg:border border-default lg:shadow-card' : 'relative w-full'">
        <slides-slide-view :slide="slide" :step="step" :vars="vars" :playing="playing" :still="watching" pointer @vars="emit('vars', $event)" />
      </div>
    </div>

    <!-- The instructor's: what to show next. Not part of what a course shows. -->
    <div v-if="!watching" class="shrink-0 flex items-center gap-1" :class="large ? 'justify-center pt-3 max-lg:pb-3' : 'h-11 px-2'">
      <div class="flex items-center gap-1" :class="large ? 'h-11 px-1.5 rounded-pill border border-default bg-default shadow-card' : 'w-full'">
        <template v-if="author">
          <DsButton size="sm" variant="ghost" color="neutral" icon="i-ri-arrow-left-s-line" :disabled="!canBack" :aria-label="$t('slides.back')" :title="$t('slides.back')" data-testid="slide-back" @click="emit('go', -1)" />
          <span class="text-xs font-semibold tabular-nums whitespace-nowrap px-1" data-testid="slide-place">
            {{ place >= 0 ? `${place + 1} / ${count}` : slide.title }}
            <span v-if="steps > 0" class="text-muted font-medium">· {{ $t('slides.step', { step, steps }) }}</span>
          </span>
          <DsButton size="sm" variant="ghost" color="neutral" icon="i-ri-arrow-right-s-line" :disabled="!canForward" :aria-label="$t('slides.forward')" :title="$t('slides.forward')" data-testid="slide-forward" @click="emit('go', 1)" />
        </template>
        <span v-else class="text-xs font-semibold truncate px-2">{{ slide.title }}</span>
        <span class="flex-1" />
        <DsButton v-if="author" size="sm" variant="ghost" color="neutral" icon="i-ri-list-unordered" :aria-label="$t('slides.open_list')" :title="$t('slides.open_list')" data-testid="slide-list" @click="emit('list')" />
        <DsButton
          size="sm" variant="ghost" color="neutral" :icon="large ? 'i-ri-collapse-diagonal-line' : 'i-ri-expand-diagonal-line'"
          :aria-label="$t(large ? 'slides.reduce' : 'slides.enlarge')" :title="$t(large ? 'slides.reduce' : 'slides.enlarge')" data-testid="slide-size" @click="emit('large', !large)"
        />
        <DsButton size="sm" variant="ghost" color="neutral" icon="i-ri-close-line" :aria-label="$t('slides.close')" :title="$t('slides.close')" data-testid="slide-close" @click="emit('close')" />
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import type { SlideScope } from '~/lib/slides/expression';
import type { Slide } from '~/lib/slides/format';

/** The slide on show in the workshop: over the workbench (`large`), or beside it. */
defineProps<{
  slide: Slide;
  step: number;
  steps: number;
  vars: SlideScope;
  large: boolean;
  /** A course is watched: nothing is chosen here. */
  watching: boolean;
  /** A course is open, watched or tried: its player bar lies over the bottom. */
  course: boolean;
  /** The one who shows the slides, and not a learner on their copy. */
  author: boolean;
  playing: boolean;
  /** Its place among the author's slides, from 0; -1 when it is not one of them. */
  place: number;
  count: number;
  canBack: boolean;
  canForward: boolean;
}>();
const emit = defineEmits<{ vars: [vars: SlideScope]; large: [large: boolean]; go: [by: 1 | -1]; list: []; close: [] }>();
</script>
