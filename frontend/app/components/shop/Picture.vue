<template>
  <!-- A product is drawn with the parts of the workshop: what one buys is what one
       has wired on the screen. A kit shows its first four parts. -->
  <div v-if="product.category === 'kit'" class="grid grid-cols-2 gap-1.5" aria-hidden="true">
    <span v-for="part in kitParts" :key="part" class="grid place-items-center min-h-0 rounded-xl bg-white p-2 last:odd:col-span-2">
      <ShopPicture :product="{ category: 'component', part, contents: [] }" class="size-full" />
    </span>
  </div>
  <svg v-else-if="known" :viewBox="box" class="pointer-events-none" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
    <ArduinoPartSvg
      :part="{ id: 'shop', type: known, x: 0, y: 0, rot: 0 }" :selected="false" :is-running="false" :led-l="false" :led-t-x="false" :led-r-x="false"
      :highlighted-pins="NONE" :faulty-pins="NONE" :pin-overload="{}" :has-warning="false" />
  </svg>
  <svg v-else-if="product.part === 'jumper-wires'" viewBox="0 0 120 80" class="pointer-events-none" fill="none" stroke-width="5" stroke-linecap="round" aria-hidden="true">
    <template v-for="(color, i) in ['#ef4444', '#eab308', '#22c55e', '#3b82f6']" :key="color">
      <path :d="`M14 ${16 + i * 16} C 45 ${-6 + i * 16}, 75 ${38 + i * 16}, 106 ${16 + i * 16}`" :stroke="color" />
      <path :d="`M6 ${16 + i * 16} h12 M102 ${16 + i * 16} h12`" stroke="#1e293b" />
    </template>
  </svg>
  <svg v-else-if="product.part === 'usb-cable'" viewBox="0 0 120 80" class="pointer-events-none" aria-hidden="true">
    <path d="M34 22 C 78 14, 88 34, 62 42 S 40 64, 86 58" fill="none" stroke="#334155" stroke-width="6" stroke-linecap="round" />
    <rect x="4" y="16" width="14" height="14" fill="#cbd5e1" stroke="#64748b" /><rect x="16" y="12" width="22" height="22" rx="3" fill="#1e293b" />
    <rect x="102" y="50" width="12" height="16" fill="#cbd5e1" stroke="#64748b" /><rect x="82" y="46" width="22" height="24" rx="3" fill="#1e293b" />
  </svg>
  <span v-else class="grid place-items-center" aria-hidden="true"><Icon name="i-ri-cpu-line" class="size-10 text-ink/60" /></span>
</template>

<script setup lang="ts">
import type { ArduinoPartType } from '~/types/arduino';
import type { Product } from '#shared/types/shop';
import { COMPONENT_CATALOG, getPartLocalBounds } from '~/lib/arduino/parts';

const props = defineProps<{ product: Pick<Product, 'category' | 'part' | 'contents'> }>();
const NONE = new Set<string>();

const { data: products } = useNuxtData<Product[]>('shop-products');
const kitParts = computed(() => props.product.contents
  .map(line => products.value?.find(p => p.slug === line.slug)?.part)
  .filter((part): part is string => !!part && part !== 'usb-cable' && part !== 'jumper-wires')
  .slice(0, 4));

const known = computed(() =>
  (props.product.part === 'arduino-uno' ? 'arduino-uno' : COMPONENT_CATALOG.find(item => item.type === props.product.part)?.type) as ArduinoPartType | undefined);
const box = computed(() => {
  const b = getPartLocalBounds(known.value!);
  return `${b.x - 8} ${b.y - 8} ${b.w + 16} ${b.h + 16}`;
});
</script>
