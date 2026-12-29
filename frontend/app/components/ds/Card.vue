<template>
  <div class="rounded-card border border-default bg-default shadow-card overflow-hidden">
    <div v-if="$slots.header" class="px-4 sm:px-6 py-4 border-b border-default"><slot name="header" /></div>
    <div class="px-4 sm:px-6 py-5"><slot /></div>
    <div v-if="$slots.footer" class="px-4 sm:px-6 py-4 border-t border-default"><slot name="footer" /></div>
  </div>
</template>
