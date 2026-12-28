<template>
  <!-- Who made a content, at the bottom left of its card. `opened`: on the pastel
       of an open card or of a page, where the name leads to the profile. -->
  <div class="flex items-center gap-2.5 min-w-0">
    <DsAvatar :face="author.face" :alt="author.username" :size="opened ? 'md' : 'sm'" />
    <div class="min-w-0">
      <NuxtLink v-if="opened" :to="localePath(`/profile/${author.username}`)" class="block text-base font-extrabold truncate text-ink hover:underline">{{ name }}</NuxtLink>
      <p v-else class="text-base font-extrabold truncate">{{ name }}</p>
      <p class="text-sm truncate" :class="opened ? 'text-ink/70' : 'text-muted'">{{ subtitle }}</p>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { PublicUser } from '#shared/types/school';

const props = defineProps<{ author: PublicUser; subtitle: string; opened?: boolean }>();
const localePath = useLocalePath();
const name = computed(() => props.author.name || props.author.username);
</script>
