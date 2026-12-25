<template>
  <div class="hidden bg-cover lg:block lg:w-1/2 auth-background">
    <div class="h-full flex items-center px-20 bg-white/60 dark:bg-gray-900/70">
      <div>
        <h2 class="text-2xl text-black font-bold sm:text-3xl dark:text-white">
          {{ $t('auth.side_title') }}
        </h2>
        <p class="mt-3 text-xl max-w-xl text-black dark:text-white">
          {{ $t('auth.side_text') }}
        </p>
      </div>
    </div>
  </div>
</template>

<style scoped lang="css">
.auth-background {
  background-image: url('~/assets/img/login-background.avif')
}
</style>
