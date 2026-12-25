<template>
  <section
    class="relative h-screen w-full flex items-center justify-center overflow-hidden dark:border-gray-800">
    <div class="w-full h-full flex justify-between items-center">
      <div
        class="text-center lg:text-left z-10 pl-10 w-2/5 flex flex-col items-start justify-center h-full">
        <h1 class="text-5xl md:text-6xl font-bold w-[500px] leading-tight dark:text-white text-gray-900 tracking-tighter whitespace-pre-line">
          {{ $t('hero.title') }}
        </h1>
        <p class="mt-6 text-lg md:text-xl dark:text-white text-gray-900 max-w-lg mx-auto lg:mx-0">
          {{ $t('hero.subtitle') }}
        </p>
        <div class="mt-10 flex flex-col sm:flex-row items-center justify-center lg:justify-start gap-4">
          <DsButton :to="localePath('/register')" color="neutral" variant="outline" size="xl" class="px-4 py-2 border-3">
            {{ $t('hero.start_learning') }}
          </DsButton>
          <DsButton
:to="localePath('/catalog')" variant="link" color="primary" size="xl"
            icon="i-heroicons-play-circle-20-solid">
            {{ $t('hero.watch_video') }}
          </DsButton>
        </div>
      </div>
      <div class="relative flex items-center justify-center w-3/5 -mr-30 -mt-30 h-full">
        <svg class="absolute inset-0 w-full h-full opacity-50 bottom-0" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M120 480 C 300 450, 400 300, 550 320" stroke="#9CA3AF" stroke-width="1.5" stroke-dasharray="5 5" />
          <path d="M550 330 C 580 420, 480 480, 450 470" stroke="#9CA3AF" stroke-width="1.5" stroke-dasharray="5 5" />
        </svg>

        <svg
viewBox="0 0 400 320" class="w-[420px] h-[340px] drop-shadow-xl" fill="none"
          xmlns="http://www.w3.org/2000/svg">
          <!-- Breadboard -->
          <rect x="10" y="150" width="220" height="140" rx="8" class="fill-gray-100 dark:fill-gray-800" stroke="#9CA3AF" stroke-width="1" />
          <g stroke="#D1D5DB" stroke-width="1">
            <line v-for="i in 10" :key="`h-${i}`" :x1="25 + i * 20" y1="160" :x2="25 + i * 20" y2="200" />
            <line v-for="i in 10" :key="`l-${i}`" :x1="25 + i * 20" y1="220" :x2="25 + i * 20" y2="280" />
          </g>

          <!-- LED -->
          <circle cx="70" cy="190" r="14" class="fill-red-400" opacity="0.9" />
          <circle cx="70" cy="190" r="14" stroke="#EF4444" stroke-width="2" fill="none" />
          <line x1="70" y1="204" x2="70" y2="230" stroke="#9CA3AF" stroke-width="2" />
          <line x1="62" y1="204" x2="62" y2="230" stroke="#9CA3AF" stroke-width="2" />

          <!-- Resistor -->
          <rect x="120" y="225" width="40" height="10" rx="2" class="fill-amber-200" stroke="#D97706" stroke-width="1.5" />
          <line x1="110" y1="230" x2="120" y2="230" stroke="#9CA3AF" stroke-width="2" />
          <line x1="160" y1="230" x2="170" y2="230" stroke="#9CA3AF" stroke-width="2" />

          <!-- Jumper wires -->
          <path d="M70 230 C 100 260, 180 260, 230 210" stroke="#F97316" stroke-width="2.5" fill="none" />
          <path d="M160 230 C 190 240, 220 230, 250 200" stroke="#3B82F6" stroke-width="2.5" fill="none" />

          <!-- Arduino Uno board -->
          <rect x="190" y="30" width="200" height="150" rx="10" class="fill-sky-100 dark:fill-sky-950" stroke="#0284C7" stroke-width="2" />
          <text x="290" y="60" text-anchor="middle" class="fill-sky-700 dark:fill-sky-300" font-size="14" font-weight="bold">ARDUINO</text>
          <rect x="330" y="75" width="40" height="40" rx="4" class="fill-gray-700" />
          <circle cx="350" cy="95" r="12" class="fill-gray-500" />
          <g>
            <rect v-for="i in 8" :key="`pin-${i}`" :x="205 + i * 18" y="170" width="6" height="12" class="fill-gray-400" />
          </g>
          <circle cx="215" cy="150" r="6" class="fill-emerald-400">
            <animate attributeName="opacity" values="1;0.3;1" dur="1.6s" repeatCount="indefinite" />
          </circle>
          <text x="230" y="154" class="fill-gray-500 dark:fill-gray-400" font-size="10">PWR</text>
        </svg>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
const localePath = useLocalePath();
</script>
