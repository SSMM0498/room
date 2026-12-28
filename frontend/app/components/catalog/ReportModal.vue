<template>
  <DsModal v-model:open="open" :title="$t('catalog.report.title')" :description="$t('catalog.report.description')">
    <template #body>
      <div v-if="sent" class="flex flex-col gap-3">
        <DsAlert color="success" :title="$t('catalog.report.sent')" />
        <DsButton class="self-end" @click="open = false">{{ $t('catalog.close') }}</DsButton>
      </div>
      <form v-else class="flex flex-col gap-3" @submit.prevent="send">
        <DsTextarea v-model="reason" :rows="4" :maxlength="1000" autofocus :placeholder="$t('catalog.report.placeholder')" />
        <p v-if="problem" class="text-sm text-error">{{ problem }}</p>
        <div class="flex justify-end gap-2">
          <DsButton variant="ghost" color="neutral" @click="open = false">{{ $t('catalog.cancel') }}</DsButton>
          <DsButton type="submit" :disabled="!reason.trim()" :loading="busy">{{ $t('catalog.report.send') }}</DsButton>
        </div>
      </form>
    </template>
  </DsModal>
</template>

<script setup lang="ts">
const props = defineProps<{ targetType: 'course' | 'montage' | 'path' | 'comment' | 'user' | 'live'; targetId: string }>();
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
