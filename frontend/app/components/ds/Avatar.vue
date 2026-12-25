<template>
  <!-- O_O: the two "O" and the "_" of the logo as a face, composed by each account.
       `alive`, for the signed-in account: it follows the pointer, smiles under it,
       looks at what is typed and closes its eyes on a password. -->
  <span
    ref="root" role="img" :aria-label="alt" :class="cn('inline-block shrink-0 rounded-[32%] select-none', SIZE[size], props.class)"
    :style="{ backgroundColor: tile.bg, color: tile.ink }"
    @pointerenter="over = true" @pointerleave="over = false"
  >
    <svg v-if="!bare" viewBox="0 0 40 40" class="block size-full" fill="none" stroke="currentColor" stroke-width="2.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path v-if="eyes === 'happy'" d="M7.5 19l5-5.500 5 5.500M22.500 19l5-5.500 5 5.500" />
      <path v-else-if="eyes === 'calm'" d="M7.5 18h10M22.500 18h10" />
      <path v-else-if="eyes === 'wince'" d="M8.500 12.500l7.500 4.700-7.500 4.700M31.500 12.500l-7.500 4.700 7.500 4.700" />
      <template v-else>
        <path v-if="eyes === 'wink'" d="M22.500 18h10" />
        <circle v-for="eye in rings" :key="eye.x" :cx="eye.x" cy="17" :r="eye.r" stroke-width="2.7" />
        <g ref="pupils" fill="currentColor" stroke="none"><circle v-for="eye in rings" :key="eye.x" :cx="eye.x" cy="17" :r="eye.r > 4 ? 2.1 : 1.3" /></g>
      </template>
      <g stroke="#155dfc">
        <path v-if="look.mouth === 'smile'" d="M14 27.500q6 6.500 12 0" />
        <circle v-else-if="look.mouth === 'round'" cx="20" cy="29.8" r="2.8" />
        <path v-else-if="look.mouth === 'cat'" d="M13.500 28l3.250 3.500 3.250-3.500 3.250 3.500 3.250-3.500" />
        <rect v-else x="14" y="28" width="12" height="2.9" rx=".6" fill="#155dfc" stroke="none" />
      </g>
    </svg>
  </span>
</template>

<script setup lang="ts">
import type { Face, FaceEyes } from '#shared/types/school';
import type { DsClass } from '~/utils/ds';

const SIZE = { '3xs': 'size-4', 'sm': 'size-7', 'md': 'size-9', '3xl': 'size-16' };
/** `bare`: the coloured tile alone, before its face arrives (layout/account.vue). */
const props = withDefaults(defineProps<{ face?: Face; alt?: string; size?: keyof typeof SIZE; alive?: boolean; bare?: boolean; class?: DsClass }>(), {
  face: undefined, alt: '', size: 'md', alive: false, bare: false, class: undefined,
});

const look = computed(() => props.face ?? defaultFace(props.alt));
const tile = computed(() => COURSE_COLOR_STYLES[look.value.color]);

const over = ref(false);
const blinking = ref(false);
const field = ref<'text' | 'password' | null>(null);
const eyes = computed<FaceEyes | 'wide'>(() => {
  const own = look.value.eyes;
  if (!props.alive) return own;
  if (over.value) return own === 'happy' ? 'open' : 'happy';
  if (blinking.value || field.value === 'password') return 'calm';
  return field.value === 'text' ? 'wide' : own;
});
const rings = computed(() => ({
  wide: [{ x: 12.5, r: 6.4 }, { x: 27.5, r: 6.4 }],
  odd: [{ x: 12.5, r: 6.6 }, { x: 27.5, r: 3.8 }],
  wink: [{ x: 12.5, r: 5.7 }],
} as Record<string, { x: number; r: number }[]>)[eyes.value] ?? [{ x: 12.5, r: 5.7 }, { x: 27.5, r: 5.7 }]);

const root = useTemplateRef<HTMLElement>('root');
const pupils = useTemplateRef<SVGGElement>('pupils');

function lookAt(x: number, y: number) {
  if (!root.value || !pupils.value) return;
  const box = root.value.getBoundingClientRect();
  const dx = x - box.left - box.width / 2;
  const dy = y - box.top - box.height / 2;
  const far = Math.hypot(dx, dy) || 1;
  const reach = Math.min(1, far / 60) * 1.9;
  pupils.value.setAttribute('transform', `translate(${dx / far * reach} ${dy / far * reach})`);
}

const onPointer = (ev: PointerEvent) => lookAt(ev.clientX, ev.clientY);

function onField(ev: Event) {
  const input = ev.target;
  const typed = input instanceof HTMLTextAreaElement
    || (input instanceof HTMLInputElement && /^(text|search|email|password|url|tel|number)$/.test(input.type));
  if (!typed) return;
  field.value = input.type === 'password' ? 'password' : 'text';
  // About where the text being typed ends.
  const box = input.getBoundingClientRect();
  void nextTick(() => lookAt(box.left + Math.min(20 + input.value.length * 8, box.width), box.top + Math.min(20, box.height / 2)));
}
const onLeaveField = () => { field.value = null; };

let timer: ReturnType<typeof setInterval> | undefined;
onMounted(() => {
  if (!props.alive) return;
  window.addEventListener('pointermove', onPointer, { passive: true });
  document.addEventListener('focusin', onField);
  document.addEventListener('input', onField);
  document.addEventListener('focusout', onLeaveField);
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  timer = setInterval(() => {
    blinking.value = true;
    setTimeout(() => { blinking.value = false; }, 140);
  }, 4200);
});
onBeforeUnmount(() => {
  clearInterval(timer);
  window.removeEventListener('pointermove', onPointer);
  document.removeEventListener('focusin', onField);
  document.removeEventListener('input', onField);
  document.removeEventListener('focusout', onLeaveField);
});
</script>
