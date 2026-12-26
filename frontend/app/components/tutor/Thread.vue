<template>
  <div class="space-y-3 text-sm" role="log" data-testid="tutor-thread">
    <div v-for="message in messages" :key="message.key" class="space-y-2.5">
      <p v-if="!message.more" class="ml-auto w-fit max-w-[85%] px-3.5 py-2 rounded-2xl bg-primary/10 text-primary break-words">{{ message.question }}</p>

      <p v-if="message.state === 'waiting'" class="flex items-center gap-2 text-muted" role="status">
        <Icon name="i-ri-sparkling-2-line" class="size-4 animate-pulse" />{{ $t('tutor.thinking') }}
      </p>
      <p v-for="(paragraph, index) in tutorParagraphs(message.text)" :key="index" class="leading-relaxed break-words">
        <template v-for="(piece, at) in paragraph" :key="at">
          <code v-if="piece.code" class="px-1 py-0.5 rounded bg-elevated font-mono text-[0.9em]">{{ piece.text }}</code>
          <template v-else>{{ piece.text }}</template>
        </template>
      </p>

      <div v-if="message.contents.length" class="grid gap-2 sm:grid-cols-[repeat(auto-fit,minmax(150px,1fr))]">
        <NuxtLink
          v-for="content in message.contents" :key="content.ref" :to="localePath(content.to)" data-testid="tutor-content"
          class="block px-3 py-2 rounded-2xl border border-default hover:border-primary outline-none focus-visible:ring-3 focus-visible:ring-primary/35 transition-colors"
        >
          <span class="block text-xs text-muted">{{ $t(`tutor.type.${content.type}`) }}</span>
          <span class="block font-semibold">{{ content.title }}</span>
        </NuxtLink>
      </div>

      <DsButton v-if="message.show && workshop" size="xs" variant="soft" color="neutral" icon="i-ri-focus-3-line" data-testid="tutor-show" @click="emit('show', message)">
        {{ $t('tutor.show') }}
      </DsButton>

      <div v-if="message.fix && workshop" class="rounded-2xl border border-default overflow-hidden" data-testid="tutor-fix">
        <pre class="px-3 py-1.5 overflow-x-auto font-mono text-xs bg-error/10">- {{ message.fix.before }}</pre>
        <pre class="px-3 py-1.5 overflow-x-auto font-mono text-xs bg-success/10">+ {{ message.fix.after }}</pre>
        <div class="flex items-center gap-2 p-2">
          <DsButton size="xs" :variant="message.fix.applied ? 'soft' : 'solid'" :color="message.fix.applied ? 'neutral' : 'primary'" data-testid="tutor-apply" @click="emit('apply', message)">
            {{ $t(message.fix.applied ? 'tutor.undo' : 'tutor.apply') }}
          </DsButton>
          <span v-if="message.fix.applied" class="text-xs text-muted">{{ $t('tutor.applied') }}</span>
        </div>
      </div>

      <div v-if="message.problem" class="px-3.5 py-2.5 rounded-2xl bg-elevated space-y-2" role="alert" data-testid="tutor-problem">
        <p>{{ $t(`tutor.error.${message.problem}`) }}</p>
        <div v-if="message.problem === 'account'" class="flex gap-2">
          <DsButton size="xs" :to="localePath('/register')">{{ $t('header.sign_up') }}</DsButton>
          <DsButton size="xs" variant="soft" color="neutral" :to="localePath('/login')">{{ $t('header.sign_in') }}</DsButton>
        </div>
        <DsButton v-else-if="message.problem === 'down' || message.problem === 'cut'" size="xs" variant="soft" color="neutral" :disabled="busy" @click="emit('retry', message)">
          {{ $t('tutor.retry') }}
        </DsButton>
      </div>

      <div v-if="message.state === 'done'" class="flex flex-wrap items-center gap-1.5">
        <template v-if="workshop && message.inWorkshop && message.level < 3 && message === messages.at(-1)">
          <DsButton v-if="message.level === 1" size="xs" variant="soft" color="neutral" data-testid="tutor-more" @click="emit('more', message, 2)">{{ $t('tutor.more') }}</DsButton>
          <DsButton size="xs" variant="soft" color="neutral" data-testid="tutor-solution" @click="emit('more', message, 3)">{{ $t('tutor.solution') }}</DsButton>
        </template>
        <DsButton
          v-for="useful in [true, false]" :key="String(useful)" size="xs" :variant="message.useful === useful ? 'soft' : 'ghost'" color="neutral"
          :icon="useful ? 'i-ri-thumb-up-line' : 'i-ri-thumb-down-line'" :aria-pressed="message.useful === useful"
          :aria-label="$t(useful ? 'tutor.useful' : 'tutor.not_useful')" @click="review(message, useful)"
        />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { TutorMessage } from '~/composables/useTutor';

/** The exchanges with the tutor, as shown under the search field and in the workshop. */
defineProps<{
  /** The circuit and the program are on the page: places can be shown and corrections applied. */
  workshop?: boolean;
}>();
const emit = defineEmits<{
  show: [message: TutorMessage];
  apply: [message: TutorMessage];
  more: [message: TutorMessage, level: 2 | 3];
  retry: [message: TutorMessage];
}>();

const localePath = useLocalePath();
const { messages, busy, review } = useTutor();
</script>
