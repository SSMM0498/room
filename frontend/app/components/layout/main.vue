<template>
  <!-- Below the fixed header. Pages scroll with the window; each one sets its own width. -->
  <main class="bg-base m-0 flex flex-row justify-center items-start w-full">
    <slot />
  </main>
</template>

<style scoped>
main {
  @apply mt-[60px] w-full;
  min-height: calc(100vh - 85px);
  /* The footer is fixed over the end of the page: this keeps the content clear of it. */
  --page-end: 28px;
  padding-bottom: var(--page-end);
}
</style>
