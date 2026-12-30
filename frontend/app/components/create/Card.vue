<template>
  <!-- A choice under its own drawing (the slot): a type of content to create, or an answer of the guide. Without an address it is held. -->
  <component
    :is="to ? NuxtLink : 'div'" :to="to" :aria-disabled="!to || undefined"
    class="group flex rounded-card bg-default dark:bg-elevated shadow-card overflow-hidden outline-none transition focus-visible:ring-3 focus-visible:ring-primary/35"
    :class="[row ? 'max-sm:items-stretch sm:flex-col' : 'flex-col', to ? 'hover:shadow-card-hover hover:-translate-y-0.5 motion-reduce:hover:translate-y-0' : 'opacity-50']"
  >
    <span class="block shrink-0 overflow-hidden" :class="row ? 'max-sm:w-[42%] max-sm:min-h-28' : 'h-44 bg-primary'">
      <span class="block size-full *:block *:size-full transition duration-300" :class="to && 'group-hover:scale-105 motion-reduce:group-hover:scale-100'"><slot /></span>
    </span>
    <span class="flex flex-col gap-1" :class="row ? 'p-4 sm:p-5 max-sm:self-center' : 'p-5'">
      <span class="font-extrabold leading-tight" :class="row ? 'text-lg sm:text-xl' : 'text-xl'">{{ title }}</span>
      <span class="text-sm text-muted">{{ text }}</span>
    </span>
  </component>
</template>

<script setup lang="ts">
import type { RouteLocationRaw } from 'vue-router';
import { NuxtLink } from '#components';

/** `row`: on a phone the drawing goes beside the words, so that every answer stays on the screen. */
defineProps<{ title: string; text: string; to?: RouteLocationRaw; row?: boolean }>();
</script>
