<template>
  <input
    v-bind="field"
    type="number"
    :value="model ?? ''"
    :min="min"
    :max="max"
    :step="step"
    :class="cn(DS_FIELD, DS_FIELD_SIZE[size], size === 'md' && DS_FIELD_TYPED, 'tabular-nums', props.class)"
    @change="onChange"
  >
</template>

<script setup lang="ts">
import type { DsClass, DsSize } from '~/utils/ds';

const props = withDefaults(defineProps<{ min?: number; max?: number; step?: number; size?: DsSize; class?: DsClass }>(), {
  min: undefined, max: undefined, step: 1, size: 'md', class: undefined,
});
const model = defineModel<number>();
const { attrs: field } = useDsField();

/** Applied when the field is left, and kept inside the limits; an empty or invalid entry is undone. */
function onChange(event: Event) {
  const input = event.target as HTMLInputElement;
  if (input.value !== '' && Number.isFinite(input.valueAsNumber)) {
    model.value = Math.min(props.max ?? Infinity, Math.max(props.min ?? -Infinity, input.valueAsNumber));
  }
  input.value = String(model.value ?? '');
}
</script>
