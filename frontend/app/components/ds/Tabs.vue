<template>
  <TabsRoot :model-value="current" :orientation="orientation" class="flex flex-col gap-2 min-w-0" @update:model-value="select">
    <TabsList
      class="flex max-w-full overflow-x-auto no-scrollbar"
      :class="[
        orientation === 'vertical' ? 'flex-col gap-1' : variant === 'link' ? 'gap-6 border-b border-default' : 'gap-1 w-fit rounded-pill bg-elevated p-1',
      ]"
    >
      <TabsTrigger
        v-for="(item, i) in items"
        :key="valueOf(item, i)"
        :value="valueOf(item, i)"
        class="inline-flex items-center gap-2 shrink-0 text-sm font-semibold text-muted cursor-pointer whitespace-nowrap transition outline-none hover:text-default focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-primary/35"
        :class="orientation === 'vertical'
          ? 'rounded-pill px-4 py-2.5 hover:bg-elevated data-[state=active]:bg-inverted data-[state=active]:text-inverted'
          : variant === 'link'
            ? 'border-b-2 border-transparent py-2.5 data-[state=active]:border-primary data-[state=active]:text-default'
            : 'rounded-pill px-4 py-1.5 data-[state=active]:bg-inverted data-[state=active]:text-inverted'"
      >
        <Icon v-if="item.icon" :name="item.icon" class="size-4 shrink-0" />{{ item.label }}
      </TabsTrigger>
    </TabsList>
    <template v-if="content">
      <TabsContent v-for="(item, i) in items" :key="valueOf(item, i)" :value="valueOf(item, i)" class="outline-none">
        <slot v-if="item.slot" :name="item.slot" />
      </TabsContent>
    </template>
  </TabsRoot>
</template>

<script setup lang="ts">
import { TabsContent, TabsList, TabsRoot, TabsTrigger } from 'reka-ui';
import type { DsTabItem } from '~/utils/ds';

/** Each item fills the slot it names; with `content: false` the page shows what it wants from the value. */
const props = withDefaults(defineProps<{
  /** Left out, the component keeps the open tab itself. */
  modelValue?: string;
  items: DsTabItem[];
  variant?: 'pill' | 'link';
  orientation?: 'horizontal' | 'vertical';
  content?: boolean;
}>(), { modelValue: undefined, variant: 'pill', orientation: 'horizontal', content: true });

const valueOf = (item: DsTabItem, index: number) => item.value ?? item.slot ?? String(index);
const emit = defineEmits<{ 'update:modelValue': [value: string] }>();

const current = ref(props.modelValue ?? (props.items[0] ? valueOf(props.items[0], 0) : ''));
watch(() => props.modelValue, (value) => { if (value !== undefined) current.value = value; });

function select(value: string | number) {
  current.value = String(value);
  emit('update:modelValue', current.value);
}
</script>
