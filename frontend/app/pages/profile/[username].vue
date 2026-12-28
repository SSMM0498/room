<template>
  <div v-if="profile" class="w-full max-w-6xl mx-auto px-4 sm:px-6 py-8 flex flex-col gap-10">
    <header class="flex flex-wrap items-center gap-5 rounded-card p-5 sm:p-8" :style="{ backgroundColor: ts.bg }">
      <DsAvatar :face="profile.user.face" :alt="profile.user.username" size="3xl" class="ring-4 ring-white" />
      <div class="flex flex-col gap-0.5 grow min-w-0">
        <h1 class="text-3xl sm:text-4xl font-extrabold leading-tight text-ink break-words">{{ profile.user.name || profile.user.username }}</h1>
        <span class="text-sm font-semibold" :style="{ color: ts.ink }">@{{ profile.user.username }}</span>
        <p v-if="profile.user.bio" class="whitespace-pre-line max-w-2xl text-ink/75 mt-1">{{ profile.user.bio }}</p>
        <p class="text-sm font-semibold text-ink/75 mt-1">
          {{ $t('catalog.profile.followers', followers) }} · {{ $t('catalog.profile.following', profile.following) }}
        </p>
      </div>
      <div class="flex gap-2">
        <DsButton v-if="isMe" class="bg-white text-ink hover:bg-white/80" :to="localePath('/settings')">{{ $t('catalog.profile.edit') }}</DsButton>
        <DsButton v-else :class="isFollowing && 'bg-white text-ink hover:bg-white/80'" :loading="busy" @click="toggleFollow()">
          {{ isFollowing ? $t('catalog.profile.unfollow') : $t('catalog.profile.follow') }}
        </DsButton>
        <DsButton v-if="!isMe" class="bg-white text-ink hover:bg-white/80" icon="i-ri-flag-line" :aria-label="$t('catalog.report.button')" @click="startReport()" />
      </div>
    </header>
    <p v-if="problem" class="text-sm text-error -mt-6">{{ problem }}</p>

    <section class="flex flex-col gap-4">
      <DsHeading :level="2" :title="$t('catalog.profile.tutorials')" />
      <CatalogIdeas v-if="!profile.tutorials.length" :about="isMe ? 'tutorial' : 'courses'" icon="i-ri-slideshow-line" :text="$t('catalog.profile.noTutorials')" />
      <div v-else class="grid gap-5 grid-cols-[repeat(auto-fill,minmax(280px,1fr))]">
        <CatalogCourseCardDS v-for="course in profile.tutorials" :key="course.id" :course="course" />
      </div>
    </section>

    <section v-if="profile.paths?.length" class="flex flex-col gap-4">
      <DsHeading :level="2" :title="$t('catalog.profile.paths')" />
      <div class="grid gap-5 grid-cols-[repeat(auto-fill,minmax(280px,1fr))]">
        <CatalogPathCard v-for="path in profile.paths" :key="path.id" :path="path" />
      </div>
    </section>

    <section class="flex flex-col gap-4">
      <DsHeading :level="2" :title="$t('catalog.profile.montages')" />
      <CatalogIdeas v-if="!profile.montages.length" :about="isMe ? 'circuit' : 'montages'" icon="i-ri-cpu-line" :text="$t('catalog.profile.noMontages')" />
      <div v-else class="grid gap-5 grid-cols-[repeat(auto-fill,minmax(280px,1fr))]">
        <CatalogMontageCard v-for="montage in profile.montages" :key="montage.id" :montage="montage" />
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

// Each member keeps one of the pastel colours, drawn from their name.
const ts = computed(() => themeStyle(`@${profile.value?.user.username ?? ''}`));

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
