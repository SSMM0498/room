<template>
  <div class="flex flex-col gap-4">
    <UInput v-model="q" icon="i-ri-search-line" :placeholder="$t('admin.users.search')" class="max-w-sm" />
    <UAlert v-if="problem" color="error" variant="subtle" :title="problem" />
    <p v-if="!data" class="text-muted">{{ $t('admin.loading') }}</p>
    <div v-else class="flex flex-col divide-y divide-default border border-default rounded-lg">
      <div v-for="row in data.items" :key="row.id" class="flex flex-wrap items-center gap-3 p-3">
        <div class="grow min-w-48">
          <p class="font-medium">{{ row.name || row.username }} <span class="text-muted font-normal">@{{ row.username }}</span></p>
          <p class="text-sm text-muted">{{ row.email }} · {{ new Date(row.created).toLocaleDateString(locale) }}</p>
        </div>
        <UBadge v-if="row.suspended" color="error" variant="subtle">{{ $t('admin.users.suspended') }}</UBadge>
        <UBadge v-if="!row.verified" color="warning" variant="subtle">{{ $t('admin.users.unverified') }}</UBadge>
        <USelect :model-value="row.role" :items="roleItems" :disabled="row.id === me?.id" class="w-36" @update:model-value="(v: string) => setRole(row.id, v)" />
        <UButton size="sm" variant="outline" :color="row.suspended ? 'neutral' : 'error'" :disabled="row.id === me?.id" @click="setSuspended(row.id, !row.suspended)">
          {{ row.suspended ? $t('admin.users.reinstate') : $t('admin.users.suspend') }}
        </UButton>
      </div>
      <p v-if="!data.items.length" class="p-3 text-muted">{{ $t('admin.users.none') }}</p>
    </div>
    <UPagination v-if="data && data.totalPages > 1" v-model:page="page" :total="data.totalItems" :items-per-page="data.perPage" />
  </div>
</template>

<script setup lang="ts">
import { getApiErrorMessage } from '~/utils/api-error';

const { t, locale } = useI18n();
const admin = useAdmin();
const me = useAuthUser() as Ref<{ id: string } | null>;

const q = ref('');
const page = ref(1);
const problem = ref('');
const roleItems = computed(() => [
  { value: 'learner', label: t('admin.users.role.learner') },
  { value: 'admin', label: t('admin.users.role.admin') },
]);

const debounced = refDebounced(q, 300);
watch(debounced, () => { page.value = 1; });
const { data, refresh } = await useAsyncData('admin-users', () => admin.users({ q: debounced.value, page: page.value }), {
  server: false, watch: [debounced, page],
});

async function act(action: () => Promise<unknown>) {
  problem.value = '';
  try {
    await action();
    await refresh();
  } catch (error) {
    problem.value = getApiErrorMessage(error, t('community.error'));
  }
}

const setRole = (id: string, role: string) => act(() => admin.setRole(id, role));
const setSuspended = (id: string, suspended: boolean) => act(() => admin.setSuspended(id, suspended));
</script>
