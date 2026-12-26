<template>
  <div class="bg-default border border-default rounded-card shadow-pop overflow-y-auto max-h-[min(70dvh,640px)] text-default" data-testid="search-panel" @mousedown="keepFocus">
    <ul v-if="options.length" :id="listId" role="listbox" class="p-1.5">
      <template v-for="(option, index) in options" :key="option.key">
        <li v-if="option.content && !options[index - 1]?.content" role="presentation" class="px-3 pt-2 pb-1 text-xs text-muted">{{ $t('tutor.in_catalog') }}</li>
        <li
          :id="`${listId}-${index}`" role="option" :aria-selected="index === at" :data-testid="`search-${option.kind}`"
          class="flex items-center gap-2.5 px-3 py-2 rounded-2xl text-sm cursor-pointer" :class="index === at ? 'bg-primary/10' : ''"
          @mousemove="at = index" @click="choose(option)"
        >
          <Icon :name="option.icon" class="size-4 shrink-0 text-muted" />
          <span class="min-w-0 truncate" :class="{ 'font-medium': option.content }">{{ option.label }}</span>
          <span class="ml-auto shrink-0 text-xs text-muted">{{ option.note }}</span>
        </li>
      </template>
    </ul>
    <div v-if="messages.length" ref="talk" class="p-4 space-y-3" :class="{ 'border-t border-default': options.length }">
      <TutorThread @retry="message => retry(message)" />
      <footer class="flex items-center gap-2">
        <p class="text-xs text-muted">{{ $t('tutor.can_be_wrong') }}</p>
        <TutorLeft class="ml-auto" />
        <DsButton size="xs" variant="ghost" color="neutral" icon="i-ri-refresh-line" :aria-label="$t('tutor.restart')" :title="$t('tutor.restart')" @click="restart" />
      </footer>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { TutorContent } from '#shared/types/tutor';

/**
 * Under the search field: the catalog or the tutor, whichever the text calls
 * for first, then what rOOm has about it, then the conversation. The field keeps
 * the keyboard and passes it here (`onKey`).
 */
const props = defineProps<{ text: string; listId: string }>();
const emit = defineEmits<{ search: []; asked: []; opened: [] }>();

interface Option { key: string; kind: 'catalog' | 'tutor' | 'content'; icon: string; label: string; note: string; content?: TutorContent }

const { t, locale } = useI18n();
const localePath = useLocalePath();
const { enabled, busy, messages, ask, retry, restart } = useTutor();

const typed = computed(() => props.text.trim());
const settled = refDebounced(typed, 250);
const contents = ref<TutorContent[]>([]);
watch([settled, locale], async ([text]) => {
  if (text.length < 2) {
    contents.value = [];
    return;
  }
  const found = await $fetch<TutorContent[]>('/api/catalog/suggest', { query: { q: text, locale: locale.value } }).catch(() => []);
  if (settled.value === text) contents.value = found;
}, { immediate: true });

const ICONS: Record<TutorContent['type'], string> = {
  course: 'i-lucide-graduation-cap', path: 'i-ri-route-line', montage: 'i-lucide-cpu', example: 'i-lucide-cpu', product: 'i-ri-shopping-bag-3-line',
};
const options = computed<Option[]>(() => {
  const text = typed.value;
  if (!text) return [];
  const catalog: Option = { key: 'catalog', kind: 'catalog', icon: 'i-ri-search-line', label: t('tutor.search_for', { text }), note: enabled.value ? t('tutor.free') : '' };
  const tutor: Option = { key: 'tutor', kind: 'tutor', icon: 'i-ri-sparkling-2-line', label: t('tutor.ask_for', { text }), note: t('tutor.one_question') };
  return [
    ...(!enabled.value ? [catalog] : isQuestion(text) ? [tutor, catalog] : [catalog, tutor]),
    ...contents.value.map((content): Option => ({ key: content.ref, kind: 'content', icon: ICONS[content.type], label: content.title, note: t(`tutor.type.${content.type}`), content })),
  ];
});
const at = ref(0);
watch(typed, () => { at.value = 0; });

function choose(option: Option | undefined) {
  if (!option) return;
  if (option.kind === 'catalog') emit('search');
  else if (option.content) {
    emit('opened');
    void navigateTo(localePath(option.content.to));
  } else if (!busy.value) {
    ask(typed.value);
    emit('asked');
  }
}

/** The arrows and Enter of the field. True when the key was used. */
function onKey(event: KeyboardEvent): boolean {
  const count = options.value.length;
  if (event.isComposing || !count) return false;
  if (event.key === 'ArrowDown') at.value = (at.value + 1) % count;
  else if (event.key === 'ArrowUp') at.value = (at.value + count - 1) % count;
  else if (event.key === 'Enter') choose(options.value[at.value]);
  else return false;
  event.preventDefault();
  return true;
}
const active = computed(() => (options.value.length ? `${props.listId}-${at.value}` : undefined));

/** A click on the list must not take the keyboard away from the field. */
function keepFocus(event: MouseEvent) {
  if ((event.target as HTMLElement).closest('[role=option]')) event.preventDefault();
}

const talk = useTemplateRef<HTMLElement>('talk');
watch(() => [messages.value.length, messages.value.at(-1)?.text.length, messages.value.at(-1)?.state], () => {
  const panel = talk.value?.parentElement;
  if (panel) panel.scrollTop = panel.scrollHeight;
}, { flush: 'post' });

defineExpose({ onKey, active });
</script>
