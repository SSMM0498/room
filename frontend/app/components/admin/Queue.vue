<template>
  <div class="flex flex-col gap-4">
    <UAlert v-if="problem" color="error" variant="subtle" :title="problem" />
    <p v-if="!queue" class="text-muted">{{ $t('admin.loading') }}</p>
    <p v-else-if="!queue.contents.length" class="text-muted">{{ $t('admin.queue.empty') }}</p>
    <UCard v-for="item in queue?.contents" :key="`${item.type}-${item.id}`">
      <div class="flex flex-col gap-3">
        <div class="flex flex-wrap items-center gap-2">
          <h3 class="font-medium">{{ item.title }}</h3>
          <UBadge variant="outline" color="neutral">{{ $t(`admin.queue.kind.${item.kind}`) }}</UBadge>
          <span class="text-sm text-muted">
            @{{ item.author.username }} · {{ new Date(item.created).toLocaleDateString(locale) }}
          </span>
          <NuxtLink :to="localePath(item.type === 'montage' ? `/montage/${item.id}` : `/catalog/course/${item.slug}`)" class="text-sm underline">
            {{ $t('admin.queue.open') }}
          </NuxtLink>
        </div>
        <div v-if="item.moderation_note" class="text-sm">
          <span class="text-muted">{{ $t('admin.queue.why') }}</span>
          <CommunityModerationNote :note="item.moderation_note" />
        </div>
        <UInput v-model="notes[item.id]" :placeholder="$t('admin.queue.notePlaceholder')" :maxlength="2000" />
        <div class="flex flex-wrap gap-2">
          <UButton size="sm" color="success" @click="decide(item, 'public')">{{ $t('admin.queue.publish') }}</UButton>
          <UButton size="sm" color="success" variant="outline" @click="decide(item, 'unlisted')">{{ $t('admin.queue.publishUnlisted') }}</UButton>
          <UButton size="sm" color="warning" variant="outline" @click="decide(item, 'draft')">{{ $t('admin.queue.refuse') }}</UButton>
          <UButton size="sm" color="error" variant="outline" @click="decide(item, 'removed')">{{ $t('admin.queue.remove') }}</UButton>
        </div>
      </div>
    </UCard>
  </div>
</template>

<script setup lang="ts">
import type { AdminQueueItem } from '#shared/types/school';
import { getApiErrorMessage } from '~/utils/api-error';

const { t, locale } = useI18n();
const localePath = useLocalePath();
const admin = useAdmin();
const { data: queue, refresh } = await useAsyncData('admin-queue', () => admin.queue(), { server: false });

const notes = reactive<Record<string, string>>({});
const problem = ref('');

// Refusing sends the content back to its author as a draft, with the note; removing hides it.
async function decide(item: AdminQueueItem, status: string) {
  problem.value = '';
  try {
    await admin.moveContent(item, status, notes[item.id] ?? '');
    await refresh();
  } catch (error) {
    problem.value = getApiErrorMessage(error, t('community.error'));
  }
}
</script>
