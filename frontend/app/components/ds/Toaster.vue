<template>
  <ClientOnly>
    <Teleport to="body">
      <TransitionGroup
        tag="div"
        data-ds-toaster
        aria-live="polite"
        class="fixed bottom-10 left-1/2 z-[100] -translate-x-1/2 flex flex-col gap-2 w-[min(24rem,calc(100vw-2rem))] pointer-events-none"
        enter-active-class="transition duration-200"
        enter-from-class="opacity-0 translate-y-3"
        leave-active-class="transition duration-150"
        leave-to-class="opacity-0"
      >
        <div
          v-for="toast in toasts"
          :key="toast.id"
          class="pointer-events-auto flex items-start gap-3 rounded-2xl border border-default bg-default text-default shadow-pop p-4 text-sm"
          @pointerenter="hold(toast.id)"
          @pointerleave="release(toast.id)"
          @focusin="hold(toast.id)"
          @focusout="release(toast.id)"
        >
          <span class="grid place-items-center size-6 shrink-0 rounded-full" :class="DS_SOFT[toast.color]"><Icon :name="ICON[toast.color]" class="size-4" /></span>
          <div class="grow min-w-0 pt-0.5">
            <p class="font-semibold">{{ toast.title }}</p>
            <p v-if="toast.description" class="mt-0.5 text-muted break-words">{{ toast.description }}</p>
            <div v-if="toast.actions?.length" class="mt-2 flex flex-wrap gap-2">
              <DsButton
                v-for="action in toast.actions"
                :key="action.label"
                size="xs"
                variant="outline"
                color="neutral"
                @click="action.onClick(); remove(toast.id)"
              >
                {{ action.label }}
              </DsButton>
            </div>
          </div>
          <DsButton icon="i-ri-close-line" size="xs" variant="ghost" color="neutral" :aria-label="$t('ds.close')" @click="remove(toast.id)" />
        </div>
      </TransitionGroup>
    </Teleport>
  </ClientOnly>
</template>

<script setup lang="ts">
import type { DsColor } from '~/utils/ds';

const ICON: Record<DsColor, string> = {
  primary: 'i-ri-information-line', neutral: 'i-ri-information-line', info: 'i-ri-information-line',
  success: 'i-ri-check-line', warning: 'i-ri-alert-line', error: 'i-ri-close-circle-line',
};
const { toasts, remove, hold, release, leavePage } = useToast();
const route = useRoute();
watch(() => route.path, leavePage);
</script>
