<template>
  <SelectRoot :model-value="modelValue" :disabled="disabled" @update:model-value="emit('update:modelValue', $event as T)">
    <SelectTrigger
      v-bind="{ ...field, ...$attrs }"
      :class="cn(DS_FIELD, DS_FIELD_SIZE[size], 'inline-flex items-center gap-2 w-auto text-left cursor-pointer', props.class)"
    >
      <Icon v-if="current?.icon" :name="current.icon" class="size-4 shrink-0" />
      <span class="grow truncate" :class="{ 'text-dimmed': !current }">{{ current?.label ?? placeholder ?? '' }}</span>
      <Icon name="i-ri-arrow-down-s-line" class="size-4 shrink-0 text-muted" />
    </SelectTrigger>
    <SelectPortal>
      <SelectContent position="popper" :side-offset="6" :class="cn(DS_POPUP, 'min-w-[var(--reka-select-trigger-width)] max-h-[min(20rem,var(--reka-select-content-available-height))] overflow-hidden')">
        <SelectViewport class="p-1.5">
          <SelectItem
            v-for="item in items"
            :key="item.value"
            :value="item.value"
            :disabled="item.disabled"
            class="flex items-center gap-2 rounded-xl px-3 py-2 cursor-pointer outline-none data-[highlighted]:bg-elevated data-[disabled]:opacity-50 data-[disabled]:pointer-events-none"
            :class="size === 'xs' ? 'text-xs' : 'text-sm'"
          >
            <Icon v-if="item.icon" :name="item.icon" class="size-4 shrink-0" />
            <SelectItemText class="grow truncate">{{ item.label }}</SelectItemText>
            <SelectItemIndicator class="ml-auto flex"><Icon name="i-ri-check-line" class="size-4 text-primary" /></SelectItemIndicator>
          </SelectItem>
        </SelectViewport>
      </SelectContent>
    </SelectPortal>
  </SelectRoot>
</template>

<script setup lang="ts" generic="T extends string">
import { SelectContent, SelectItem, SelectItemIndicator, SelectItemText, SelectPortal, SelectRoot, SelectTrigger, SelectViewport } from 'reka-ui';
import type { DsClass, DsOption, DsSize } from '~/utils/ds';

defineOptions({ inheritAttrs: false });
const props = withDefaults(defineProps<{
  /** Empty while nothing is chosen: the placeholder shows. */
  modelValue?: T;
  items: DsOption<T>[];
  placeholder?: string;
  size?: DsSize;
  disabled?: boolean;
  class?: DsClass;
}>(), { modelValue: undefined, placeholder: undefined, size: 'md', class: undefined });

const emit = defineEmits<{ 'update:modelValue': [value: T] }>();
const { attrs: field } = useDsField();
const current = computed(() => props.items.find(item => item.value === props.modelValue));
</script>
