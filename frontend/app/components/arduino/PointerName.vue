<template>
  <g transform="translate(14, 16)" data-testid="peer-name">
    <rect :width="width" height="18" rx="9" :fill="colour" />
    <text x="8" y="12.5" font-size="11" font-weight="600" fill="#fff">{{ short }}</text>
  </g>
</template>

<script setup lang="ts">
/** The name beside the pointer of someone who takes part in a live. */
const props = defineProps<{ name: string; colour: string }>();
const short = computed(() => (props.name.length > 18 ? `${props.name.slice(0, 17)}…` : props.name));
const width = computed(() => 16 + short.value.length * 6.6);
</script>
