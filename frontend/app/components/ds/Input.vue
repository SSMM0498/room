<template>
  <div :class="cn('relative inline-block', props.class)">
    <Icon v-if="icon" :name="icon" class="absolute left-3 top-1/2 -translate-y-1/2 text-dimmed pointer-events-none" :class="size === 'xs' ? 'size-3.5' : 'size-4'" />
    <input
      ref="input"
      v-bind="{ ...field, ...$attrs }"
      :value="model ?? ''"
      :type="type"
      :class="cn(DS_FIELD, DS_FIELD_SIZE[size], icon && (size === 'xs' ? 'pl-8' : 'pl-9'), $slots.trailing && 'pr-10', pill && 'rounded-pill')"
      @input="onInput"
      @blur="context?.touch('blur')"
    >
    <div v-if="$slots.trailing" class="absolute right-1.5 inset-y-0 flex items-center"><slot name="trailing" /></div>
  </div>
</template>

<script setup lang="ts">
import type { DsClass, DsSize } from '~/utils/ds';

defineOptions({ inheritAttrs: false });
const props = withDefaults(defineProps<{
  type?: string;
  size?: DsSize;
  icon?: string;
  /** Fully rounded, for search boxes. */
  pill?: boolean;
  autofocus?: boolean;
  class?: DsClass;
}>(), { type: 'text', size: 'md', icon: undefined, class: undefined });

const [model, modifiers] = defineModel<string | number | null, 'number' | 'trim'>();
const { field: context, attrs: field } = useDsField();
const input = useTemplateRef<HTMLInputElement>('input');

function onInput(event: Event) {
  const { value } = event.target as HTMLInputElement;
  if (modifiers.number) model.value = value === '' || Number.isNaN(Number(value)) ? value : Number(value);
  else model.value = modifiers.trim ? value.trim() : value;
  context?.touch('input');
}

// The HTML attribute only works on page load, not in a window opened later.
onMounted(() => { if (props.autofocus) setTimeout(() => input.value?.focus()); });
</script>
