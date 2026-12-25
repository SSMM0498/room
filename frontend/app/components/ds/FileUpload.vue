<template>
  <div @dragover.prevent @drop.prevent="pick($event.dataTransfer?.files)">
    <slot :open="open" />
    <input ref="input" type="file" class="hidden" :accept="accept" :disabled="disabled" @change="onChange">
  </div>
</template>

<script setup lang="ts">
const props = defineProps<{ accept?: string; disabled?: boolean }>();
const model = defineModel<File>();
const input = useTemplateRef<HTMLInputElement>('input');

const open = () => input.value?.click();

function pick(files: FileList | null | undefined) {
  if (files?.[0] && !props.disabled) model.value = files[0];
}

function onChange() {
  pick(input.value?.files);
  // The same file can then be picked again.
  if (input.value) input.value.value = '';
}
</script>
