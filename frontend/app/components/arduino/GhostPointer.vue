<template>
  <!-- The instructor's pointer while a course is replayed, when it is not on the
       workbench (which draws its own): over the list of components, the program…
       A course holds twenty positions a second: it glides from one to the next. -->
  <svg
    v-if="place"
    class="absolute left-0 top-0 z-40 size-8 overflow-visible pointer-events-none transition-transform duration-50 ease-linear motion-reduce:transition-none"
    :style="{ transform: `translate(${place.x}px, ${place.y}px)` }"
    data-testid="course-ghost-pointer"
    aria-hidden="true"
  >
    <circle v-if="!name" r="14" fill="rgba(43, 127, 255, 0.18)" />
    <arduino-ghost-click v-if="click" :click="click" />
    <path d="M0 0 L0 17 L4.6 12.8 L7.6 19.6 L10.4 18.4 L7.4 11.6 L13.2 11.4 Z" :fill="colour ?? '#155dfc'" stroke="#fff" stroke-width="1.2" stroke-linejoin="round" />
    <arduino-pointer-name v-if="name" :name="name" :colour="colour ?? '#155dfc'" />
  </svg>
</template>

<script setup lang="ts">
import type { CoursePointer } from '~/lib/arduino/course/types';

/** `container` holds the elements named by `data-pointer`, and this pointer. */
const props = defineProps<{
  pointer: CoursePointer | null;
  click: number;
  container: HTMLElement | null;
  /** Someone else than the instructor, in a live. */
  name?: string;
  colour?: string;
  /** The person moves the lists of their own workshop: do not scroll them. */
  still?: boolean;
}>();

const place = ref<{ x: number; y: number } | null>(null);
let shownOn = '';

function update() {
  const { pointer, container } = props;
  // The same piece can be in the dock and in its tray: the one that is shown.
  const named = pointer?.on && container ? [...container.querySelectorAll<HTMLElement>(`[data-pointer="${CSS.escape(pointer.on)}"]`)] : [];
  const target = named.find(el => el.offsetWidth > 0) ?? named[0];
  if (!pointer?.on || !container || !target) {
    place.value = null;
    shownOn = '';
    return;
  }
  // A component further down the list than what this screen shows.
  if (shownOn !== pointer.on && !props.still) target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  shownOn = pointer.on;
  const box = target.getBoundingClientRect();
  // On a small screen some of the places are not shown (the list of components…).
  if (box.width === 0) {
    place.value = null;
    return;
  }
  const origin = container.getBoundingClientRect();
  // A slide says where one is in its own units, whatever its size.
  const scale = target.dataset.pointerWidth ? box.width / Number(target.dataset.pointerWidth) : 1;
  place.value = {
    x: box.left - origin.left + Math.min(Math.max(pointer.x * scale, 0), box.width),
    y: box.top - origin.top + Math.min(Math.max(pointer.y * scale, 0), box.height),
  };
}

watch(() => [props.pointer, props.container], update, { flush: 'post', immediate: true });
useResizeObserver(() => props.container, update);
onMounted(() => window.addEventListener('resize', update));
onBeforeUnmount(() => window.removeEventListener('resize', update));
</script>
