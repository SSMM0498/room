<template>
  <article class="flex gap-3">
    <DsAvatar :src="comment.author.avatar ?? undefined" :alt="comment.author.username" size="sm" />
    <div class="flex flex-col gap-1 grow min-w-0">
      <div class="flex items-center gap-2 text-sm">
        <NuxtLink v-if="!comment.removed" :to="localePath(`/profile/${comment.author.username}`)" class="font-medium hover:underline">
          {{ comment.author.name || comment.author.username }}
        </NuxtLink>
        <span class="text-muted">{{ date }}</span>
      </div>

      <p v-if="comment.removed" class="text-sm italic text-muted">{{ $t('catalog.comments.removed') }}</p>
      <form v-else-if="editing" class="flex flex-col gap-2" @submit.prevent="save">
        <DsTextarea v-model="text" :rows="2" :maxlength="2000" />
        <div class="flex gap-2">
          <DsButton type="submit" size="sm" :disabled="!text.trim()">{{ $t('catalog.save') }}</DsButton>
          <DsButton size="sm" variant="ghost" color="neutral" @click="editing = false">{{ $t('catalog.cancel') }}</DsButton>
        </div>
      </form>
      <p v-else class="whitespace-pre-line break-words">{{ comment.content }}</p>

      <div v-if="!comment.removed && !editing" class="flex gap-1 -ml-2">
        <DsButton v-if="canReply" size="xs" variant="ghost" color="neutral" @click="$emit('reply')">{{ $t('catalog.comments.reply') }}</DsButton>
        <template v-if="mine">
          <DsButton size="xs" variant="ghost" color="neutral" @click="startEdit">{{ $t('catalog.edit') }}</DsButton>
          <DsButton size="xs" variant="ghost" color="error" @click="$emit('remove', comment.id)">{{ $t('catalog.delete') }}</DsButton>
        </template>
        <DsButton v-else-if="isAdmin" size="xs" variant="ghost" color="error" @click="$emit('remove', comment.id)">
          {{ $t('catalog.comments.moderate') }}
        </DsButton>
      </div>
    </div>
  </article>
</template>

<script setup lang="ts">
import type { CommentView } from '#shared/types/school';

const props = defineProps<{ comment: CommentView; canReply: boolean }>();
const emit = defineEmits<{ reply: []; edit: [id: string, content: string]; remove: [id: string] }>();

const { locale } = useI18n();
const localePath = useLocalePath();
const user = useAuthUser();

const mine = computed(() => !!user.value && user.value.id === props.comment.author.id);
const isAdmin = computed(() => user.value?.role === 'admin');
const date = computed(() => new Date(props.comment.created).toLocaleDateString(locale.value, { dateStyle: 'medium' }));

const editing = ref(false);
const text = ref('');
const startEdit = () => { text.value = props.comment.content; editing.value = true; };
const save = () => {
  emit('edit', props.comment.id, text.value.trim());
  editing.value = false;
};
</script>
