<template>
  <!-- The first step of any creation: one card per type of content, with its own drawing. -->
  <div class="flex flex-col gap-8">
    <section v-for="group in groups" :key="group.title" class="flex flex-col gap-4">
      <h2 v-if="group.title" class="text-sm font-semibold text-muted">{{ group.title }}</h2>
      <div class="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        <component
          :is="held(type) ? 'div' : NuxtLink" v-for="type in group.types" :key="type" :to="held(type) ? undefined : linkOf(type)" :aria-disabled="held(type) || undefined"
          class="group flex flex-col rounded-card bg-default dark:bg-elevated shadow-card overflow-hidden outline-none transition focus-visible:ring-3 focus-visible:ring-primary/35"
          :class="held(type) ? 'opacity-50' : 'hover:shadow-card-hover hover:-translate-y-0.5 motion-reduce:hover:translate-y-0'" :data-testid="`create-${type}`"
        >
          <span class="block h-44 overflow-hidden bg-primary">
            <CreateArt :type="type" class="block size-full transition duration-300" :class="!held(type) && 'group-hover:scale-105 motion-reduce:group-hover:scale-100'" />
          </span>
          <span class="flex flex-col gap-1 p-5">
            <span class="text-xl font-extrabold leading-tight">{{ $t(`community.create.types.${type}.title`) }}</span>
            <span class="text-sm text-muted">{{ $t(`community.create.types.${type}.text`) }}</span>
          </span>
        </component>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { NuxtLink } from '#components';
import { ADMIN_CREATE_TYPES, CREATE_ELSEWHERE, CREATE_TYPES, NEEDS_VERIFIED } from '~/utils/create';
import type { CreateType } from '~/utils/create';

const { admin, verified } = defineProps<{ admin: boolean; verified: boolean }>();
const { t } = useI18n();
const localePath = useLocalePath();

const groups = computed(() => [
  { title: '', types: [...CREATE_TYPES] as CreateType[] },
  ...(admin ? [{ title: t('community.create.adminTypes'), types: [...ADMIN_CREATE_TYPES] as CreateType[] }] : []),
]);
const held = (type: CreateType) => !verified && NEEDS_VERIFIED.includes(type);
const linkOf = (type: CreateType) => localePath(CREATE_ELSEWHERE[type] ?? `/publish?type=${type}`);
</script>
