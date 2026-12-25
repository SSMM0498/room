<template>
  <UModal v-model:open="open" :title="$t('catalog.report.title')" :description="$t('catalog.report.description')">
    <template #body>
      <div v-if="sent" class="flex flex-col gap-3">
        <UAlert color="success" variant="subtle" :title="$t('catalog.report.sent')" />
        <UButton class="self-end" @click="open = false">{{ $t('catalog.close') }}</UButton>
      </div>
      <form v-else class="flex flex-col gap-3" @submit.prevent="send">
        <UTextarea v-model="reason" :rows="4" :maxlength="1000" autofocus :placeholder="$t('catalog.report.placeholder')" />
        <p v-if="problem" class="text-sm text-error">{{ problem }}</p>
        <div class="flex justify-end gap-2">
          <UButton variant="ghost" color="neutral" @click="open = false">{{ $t('catalog.cancel') }}</UButton>
          <UButton type="submit" :disabled="!reason.trim()" :loading="busy">{{ $t('catalog.report.send') }}</UButton>
        </div>
      </form>
    </template>
  </UModal>
</template>

<script setup lang="ts">
const props = defineProps<{ targetType: 'course' | 'montage' | 'comment' | 'user'; targetId: string }>();
const open = defineModel<boolean>('open', { default: false });
const { t } = useI18n();

const reason = ref('');
const busy = ref(false);
const sent = ref(false);
const problem = ref('');

// A fresh form each time the window opens.
watch(open, (isOpen) => {
  if (isOpen) { reason.value = ''; sent.value = false; problem.value = ''; }
});

async function send() {
  busy.value = true;
  problem.value = '';
  try {
    await $fetch('/api/reports', { method: 'POST', body: { target_type: props.targetType, target_id: props.targetId, reason: reason.value } });
    sent.value = true;
  } catch (e) {
    problem.value = getApiErrorMessage(e, t('catalog.report.failed'));
  } finally {
    busy.value = false;
  }
}
</script>
