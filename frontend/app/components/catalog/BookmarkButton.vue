<template>
  <!-- The round "save for later" button of the course cards. Keys and clicks stay
       here: the card around it reacts to them too. -->
  <button
    type="button"
    class="grid place-items-center size-9 shrink-0 rounded-full bg-white cursor-pointer transition outline-none focus-visible:ring-3 focus-visible:ring-primary/50 disabled:cursor-wait"
    :class="saved ? 'text-primary' : 'text-ink/70 hover:text-ink'"
    :aria-pressed="saved"
    :aria-label="$t('catalog.bookmark.label')"
    :title="saved ? $t('catalog.bookmark.remove') : $t('catalog.bookmark.add')"
    :disabled="busy"
    @click.stop.prevent="onClick"
    @keydown.enter.stop
    @keydown.space.stop
  >
    <Icon :name="saved ? 'i-ri-bookmark-fill' : 'i-ri-bookmark-line'" class="size-4" />
  </button>
</template>

<script setup lang="ts">
import type { CourseCard } from '#shared/types/school';

const props = defineProps<{ course: CourseCard }>();

const { t } = useI18n();
const localePath = useLocalePath();
const user = useAuthUser();
const toast = useToast();
const { load, isSaved, toggle } = useBookmarks();

onMounted(() => { void load(); });
watch(() => user.value?.id, () => { void load(); });

// The account is only known in the browser: the server draws the button empty.
const mounted = ref(false);
onMounted(() => { mounted.value = true; });
const saved = computed(() => mounted.value && isSaved(props.course.id));

const busy = ref(false);
async function onClick() {
  if (!user.value) return navigateTo(localePath('/login'));
  busy.value = true;
  try {
    await toggle(props.course);
  } catch {
    toast.add({ title: t('catalog.bookmark.failed'), color: 'error' });
  } finally {
    busy.value = false;
  }
}
</script>
