<template>
  <div v-if="profile" class="w-full max-w-6xl mx-auto p-6 flex flex-col gap-8">
    <header class="flex flex-wrap items-center gap-4">
      <DsAvatar :src="profile.user.avatar ?? undefined" :alt="profile.user.username" size="3xl" />
      <div class="flex flex-col gap-1 grow">
        <h1 class="text-2xl font-semibold">{{ profile.user.name || profile.user.username }}</h1>
        <span class="text-muted">@{{ profile.user.username }}</span>
        <p v-if="profile.user.bio" class="whitespace-pre-line max-w-2xl">{{ profile.user.bio }}</p>
        <p class="text-sm text-muted">
          {{ $t('catalog.profile.followers', followers) }} · {{ $t('catalog.profile.following', profile.following) }}
        </p>
      </div>
      <div class="flex gap-2">
        <DsButton v-if="isMe" variant="outline" color="neutral" :to="localePath('/settings')">{{ $t('catalog.profile.edit') }}</DsButton>
        <DsButton v-else :variant="isFollowing ? 'outline' : 'solid'" :loading="busy" @click="toggleFollow()">
          {{ isFollowing ? $t('catalog.profile.unfollow') : $t('catalog.profile.follow') }}
        </DsButton>
        <DsButton v-if="!isMe" variant="ghost" color="neutral" icon="i-ri-flag-line" :aria-label="$t('catalog.report.button')" @click="startReport()" />
      </div>
    </header>
    <p v-if="problem" class="text-sm text-error -mt-6">{{ problem }}</p>

    <section class="flex flex-col gap-3">
      <h2 class="text-xl font-medium">{{ $t('catalog.profile.tutorials') }}</h2>
      <p v-if="!profile.tutorials.length" class="text-muted">{{ $t('catalog.profile.noTutorials') }}</p>
      <div v-else class="grid gap-4 grid-cols-[repeat(auto-fill,minmax(280px,1fr))]">
        <CatalogCourseCard v-for="course in profile.tutorials" :key="course.id" :course="course" />
      </div>
    </section>

    <section class="flex flex-col gap-3">
      <h2 class="text-xl font-medium">{{ $t('catalog.profile.montages') }}</h2>
      <p v-if="!profile.montages.length" class="text-muted">{{ $t('catalog.profile.noMontages') }}</p>
      <div v-else class="grid gap-4 grid-cols-[repeat(auto-fill,minmax(240px,1fr))]">
        <NuxtLink
v-for="montage in profile.montages" :key="montage.id" :to="localePath(`/montage/${montage.id}`)"
          class="flex flex-col gap-2 rounded-lg border border-default p-4 hover:ring-2 hover:ring-primary transition">
          <Icon name="i-ri-cpu-line" class="size-8 text-primary" />
          <h3 class="font-medium">{{ montage.title }}</h3>
          <p v-if="montage.description" class="text-sm text-muted line-clamp-2">{{ montage.description }}</p>
          <span class="text-sm text-muted mt-auto">{{ $t('catalog.profile.parts', montage.partCount) }}</span>
        </NuxtLink>
      </div>
    </section>

    <CatalogReportModal v-model:open="reporting" target-type="user" :target-id="profile.user.id" />
  </div>
</template>

<script setup lang="ts">
import type { UserPage } from '~~/server/api/users/[username].get';

const { t } = useI18n();
const localePath = useLocalePath();
const route = useRoute();
const authUser = useAuthUser();

definePageMeta({ alias: ['/@/:username()'], name: 'profile' });

const { data: profile, error } = await useFetch<UserPage>(() => `/api/users/${route.params.username}`);
if (error.value || !profile.value) throw createError({ statusCode: 404, statusMessage: 'Not found', fatal: true });
useHead({ title: () => profile.value?.user.username ?? '' });

const isMe = computed(() => !!authUser.value && authUser.value.id === profile.value?.user.id);
const isFollowing = ref(profile.value!.isFollowing);
const followers = ref(profile.value!.followers);
const busy = ref(false);
const problem = ref('');

async function toggleFollow() {
  if (!authUser.value) return navigateTo(localePath('/login'));
  busy.value = true;
  problem.value = '';
  const username = profile.value!.user.username;
  try {
    await $fetch(`/api/users/${username}/follow`, { method: isFollowing.value ? 'DELETE' : 'POST' });
    followers.value += isFollowing.value ? -1 : 1;
    isFollowing.value = !isFollowing.value;
  } catch (e) {
    problem.value = getApiErrorMessage(e, t('catalog.profile.followFailed'));
  } finally {
    busy.value = false;
  }
}

const reporting = ref(false);
const startReport = () => {
  if (!authUser.value) return navigateTo(localePath('/login'));
  reporting.value = true;
};
</script>
