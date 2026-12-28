<template>
  <!-- Everything is created from here: the type first, then what that type asks for. -->
  <div class="w-full max-w-6xl mx-auto px-4 sm:px-6 py-8 pb-16 flex flex-col gap-6">
    <DsHeading :title="type ? $t(`community.create.types.${type}.title`) : $t('community.create.title')" :subtitle="type ? $t(`community.create.types.${type}.text`) : $t('community.create.subtitle')" />

    <DsAlert v-if="!user?.verified && (!type || NEEDS_VERIFIED.includes(type))" color="warning" icon="i-ri-mail-line" :title="$t('community.verifyRequired')">
      <template #description>
        {{ $t('community.publish.verifyText') }}
        <NuxtLink :to="localePath('/settings')" class="underline">{{ $t('community.verifyLink') }}</NuxtLink>
      </template>
    </DsAlert>

    <CreatePath v-if="type === 'path' || type === 'official-path'" :key="type" :official="type === 'official-path'" />
    <CreateLive v-else-if="type === 'live'" />
    <CreateCourse v-else-if="type" :key="type" :official="type === 'course'" />
    <template v-else>
      <CreateSteps :steps="[{ id: 'type' }, { id: 'info', disabled: true }, { id: 'publish', disabled: true }]" current="type" />
      <CreateTypes :admin="user?.role === 'admin'" :verified="!!user?.verified" />
    </template>
  </div>
</template>

<script setup lang="ts">
import type { SessionUser } from '#shared/types/school';
import { ADMIN_CREATE_TYPES, CREATE_ELSEWHERE, CREATE_TYPES, NEEDS_VERIFIED } from '~/utils/create';
import type { CreateType } from '~/utils/create';

definePageMeta({ middleware: 'auth' });
const { t } = useI18n();
const route = useRoute();
const localePath = useLocalePath();
const user = useAuthUser() as Ref<SessionUser | null>;
useHead({ title: t('community.create.title') });

/** What is being created. An address with an id and no type is a course: the workshops send there. */
const type = computed<CreateType | null>(() => {
  const asked = String(route.query.type ?? (route.query.kind === 'course' ? 'course' : route.query.id ? 'tutorial' : '')) as CreateType;
  const offered: CreateType[] = [...CREATE_TYPES, ...(user.value?.role === 'admin' ? ADMIN_CREATE_TYPES : [])];
  return offered.includes(asked) && !CREATE_ELSEWHERE[asked] ? asked : null;
});
</script>
