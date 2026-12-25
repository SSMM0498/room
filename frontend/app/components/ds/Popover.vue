<template>
  <PopoverRoot v-model:open="open">
    <PopoverTrigger as-child><slot /></PopoverTrigger>
    <PopoverPortal>
      <PopoverContent :side-offset="8" :collision-padding="8" :class="DS_POPUP"><slot name="content" :close="close" /></PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>

<script setup lang="ts">
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from 'reka-ui';

/** The content gets `close`, for a choice in it that ends the popover. */
const open = defineModel<boolean>('open', { default: false });
const close = () => { open.value = false; };
</script>
