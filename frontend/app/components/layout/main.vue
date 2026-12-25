<template>
  <!-- Below the fixed header. Pages scroll with the window; each one sets its own width. -->
  <main class="bg-base m-0 p-0 flex flex-row justify-center items-start w-full">
    <slot />
  </main>
</template>

<style scoped>
main {
  @apply mt-[60px] w-full;
  min-height: calc(100vh - 85px);
}
</style>
