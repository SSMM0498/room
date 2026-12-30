<template>
  <!-- The first step of any creation: one card per type of content, with its own drawing. -->
  <div class="flex flex-col gap-8">
    <section v-for="group in groups" :key="group.title" class="flex flex-col gap-4">
      <h2 v-if="group.title" class="text-sm font-semibold text-muted">{{ group.title }}</h2>
      <div class="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        <CreateCard
          v-for="type in group.types" :key="type" :to="held(type) ? undefined : linkOf(type)" :data-testid="`create-${type}`"
          :title="$t(`community.create.types.${type}.title`)" :text="$t(`community.create.types.${type}.text`)"
        ><CreateArt :type="type" /></CreateCard>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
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
