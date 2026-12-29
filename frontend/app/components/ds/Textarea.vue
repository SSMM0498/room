<template>
  <textarea
    ref="textarea"
    v-bind="field"
    :value="model ?? ''"
    :rows="rows"
    :class="cn(DS_FIELD, 'rounded-xl px-3.5 py-2.5 resize-y', size === 'xl' ? 'text-base' : ['text-sm', DS_FIELD_TYPED], props.class)"
    @input="onInput"
    @blur="context?.touch('blur')"
  />
</template>

<script setup lang="ts">
import type { DsClass, DsSize } from '~/utils/ds';

const props = withDefaults(defineProps<{ rows?: number; size?: DsSize; autofocus?: boolean; class?: DsClass }>(), { rows: 3, size: 'md', class: undefined });
const model = defineModel<string | null>();
const { field: context, attrs: field } = useDsField();
const textarea = useTemplateRef<HTMLTextAreaElement>('textarea');

function onInput(event: Event) {
  model.value = (event.target as HTMLTextAreaElement).value;
  context?.touch('input');
}

onMounted(() => { if (props.autofocus) setTimeout(() => textarea.value?.focus()); });
</script>
