<template>
  <!-- Its pointer is recorded in the units of the slide (1280 across), whatever its size here. -->
  <div ref="host" class="aspect-video overflow-hidden" :data-pointer="pointer ? 'slide' : undefined" :data-pointer-width="pointer ? SLIDE_WIDTH : undefined" data-testid="slide-view" />
</template>

<script setup lang="ts">
import { SLIDE_WIDTH, type Slide } from '~/lib/slides/format';
import type { SlideScope } from '~/lib/slides/expression';
import { SlideStage } from '~/lib/slides/stage';

const props = withDefaults(defineProps<{
  slide: Slide;
  step: number;
  vars?: SlideScope;
  playing?: boolean;
  /** The slide on show, that a pointer can be on; the small ones of a list are not. */
  pointer?: boolean;
  /** Only looked at: its settings do not move. */
  still?: boolean;
}>(), { vars: () => ({}) });
const emit = defineEmits<{ vars: [vars: SlideScope] }>();

const host = ref<HTMLElement | null>(null);
const { locale } = useI18n();
const colorMode = useColorMode();
let stage: SlideStage | null = null;

function show() {
  stage?.show(props.slide, {
    step: props.step, vars: props.vars, playing: props.playing, still: props.still, dark: colorMode.value === 'dark', lang: locale.value,
  });
}
onMounted(() => {
  stage = new SlideStage(host.value!, vars => emit('vars', vars));
  show();
});
watch(() => [props.slide, props.step, props.vars, props.playing, props.still, colorMode.value, locale.value], show);
onBeforeUnmount(() => stage?.dispose());
</script>
