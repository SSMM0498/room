<template>
  <section class="flex flex-col gap-4">
    <h2 class="text-xl font-medium">{{ $t('catalog.comments.title') }}</h2>

    <div v-if="!user" class="text-sm text-muted">
      <NuxtLink :to="localePath('/login')" class="underline">{{ $t('catalog.comments.signIn') }}</NuxtLink>
    </div>
    <UAlert
v-else-if="!user.verified" color="warning" variant="subtle" icon="i-ri-mail-line"
      :description="$t('catalog.comments.verifyFirst')" />
    <form v-else class="flex flex-col gap-2" @submit.prevent="post(null)">
      <UTextarea v-model="draft" :rows="2" :maxlength="2000" :placeholder="$t('catalog.comments.placeholder')" />
      <UButton type="submit" class="self-start" :disabled="!draft.trim()" :loading="busy">{{ $t('catalog.comments.post') }}</UButton>
    </form>
    <p v-if="problem" class="text-sm text-error">{{ problem }}</p>

    <p v-if="comments && !comments.length" class="text-sm text-muted">{{ $t('catalog.comments.empty') }}</p>
    <ul class="flex flex-col gap-4">
      <li v-for="comment in comments" :key="comment.id" class="flex flex-col gap-2">
        <CatalogCommentItem :comment="comment" :can-reply="canPost" @reply="startReply(comment.id)" @edit="edit" @remove="remove" />
        <ul v-if="comment.replies?.length" class="flex flex-col gap-3 ml-8 pl-4 border-l border-default">
          <li v-for="reply in comment.replies" :key="reply.id">
            <CatalogCommentItem :comment="reply" :can-reply="false" @edit="edit" @remove="remove" />
          </li>
        </ul>
        <form v-if="replyingTo === comment.id" class="ml-8 pl-4 flex flex-col gap-2" @submit.prevent="post(comment.id)">
          <UTextarea v-model="replyDraft" :rows="2" :maxlength="2000" autofocus :placeholder="$t('catalog.comments.replyPlaceholder')" />
          <div class="flex gap-2">
            <UButton type="submit" size="sm" :disabled="!replyDraft.trim()" :loading="busy">{{ $t('catalog.comments.reply') }}</UButton>
            <UButton size="sm" variant="ghost" color="neutral" @click="replyingTo = null">{{ $t('catalog.cancel') }}</UButton>
          </div>
        </form>
      </li>
    </ul>
  </section>
</template>

<script setup lang="ts">
import type { CommentView } from '#shared/types/school';

const props = defineProps<{ courseId: string }>();
const { t } = useI18n();
const localePath = useLocalePath();
const user = useAuthUser();

const { data: comments, refresh } = await useFetch<CommentView[]>(() => `/api/courses/${props.courseId}/comments`, { server: false });

const canPost = computed(() => !!user.value?.verified);
const draft = ref('');
const replyDraft = ref('');
const replyingTo = ref<string | null>(null);
const busy = ref(false);
const problem = ref('');

const startReply = (id: string) => { replyingTo.value = id; replyDraft.value = ''; };

/** Runs a write, then reloads the thread: the server is the one that knows the final state. */
async function run(action: () => Promise<unknown>) {
  busy.value = true;
  problem.value = '';
  try {
    await action();
    await refresh();
    return true;
  } catch (e) {
    problem.value = getApiErrorMessage(e, t('catalog.comments.failed'));
    return false;
  } finally {
    busy.value = false;
  }
}

async function post(replyTo: string | null) {
  const content = (replyTo ? replyDraft : draft).value.trim();
  if (!content) return;
  const ok = await run(() => $fetch(`/api/courses/${props.courseId}/comments`, { method: 'POST', body: { content, replyTo } }));
  if (ok) {
    draft.value = '';
    replyDraft.value = '';
    replyingTo.value = null;
  }
}

const edit = (id: string, content: string) =>
  run(() => $fetch(`/api/comments/${id}`, { method: 'PATCH', body: { content } }));
const remove = (id: string) =>
  run(() => $fetch(`/api/comments/${id}`, { method: 'DELETE' }));
</script>
