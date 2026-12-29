<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="fixed inset-0 z-[70] bg-black/50 data-[state=open]:animate-ds-fade" />
      <DialogContent
        class="fixed max-sm:inset-0 z-[70] sm:left-1/2 sm:top-1/2 sm:-translate-x-1/2 sm:-translate-y-1/2 sm:w-[calc(100vw-2rem)] sm:max-h-[calc(100dvh-4rem)] flex flex-col sm:rounded-card bg-default text-default shadow-pop outline-none data-[state=open]:animate-ds-fade"
        :class="size === 'lg' ? 'sm:max-w-2xl' : 'sm:max-w-lg'"
        v-bind="description ? {} : { 'aria-describedby': undefined }"
        @escape-key-down="keep"
        @interact-outside="onOutside"
      >
        <header class="flex items-start gap-3 px-4 sm:px-6 py-4 border-b border-default">
          <div class="grow min-w-0">
            <DialogTitle as="div" class="text-lg font-bold"><slot name="header">{{ title }}</slot></DialogTitle>
            <DialogDescription v-if="description" class="mt-1 text-sm text-muted">{{ description }}</DialogDescription>
          </div>
          <DialogClose v-if="dismissible" as-child>
            <DsButton icon="i-ri-close-line" size="sm" variant="ghost" color="neutral" :aria-label="$t('ds.close')" />
          </DialogClose>
        </header>
        <div v-if="$slots.body" class="max-sm:grow px-4 sm:px-6 py-5 overflow-y-auto"><slot name="body" /></div>
        <footer v-if="$slots.footer" class="max-sm:mt-auto flex flex-wrap justify-end gap-2 px-4 sm:px-6 py-4 border-t border-default"><slot name="footer" /></footer>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<script setup lang="ts">
import { DialogClose, DialogContent, DialogDescription, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui';

/** A window over the page, which takes the whole screen of a phone. `dismissible: false` leaves only its own buttons to close it. */
const props = withDefaults(defineProps<{ title?: string; description?: string; dismissible?: boolean; size?: 'md' | 'lg' }>(), {
  title: undefined, description: undefined, dismissible: true, size: 'md',
});
const open = defineModel<boolean>('open', { required: true });

function keep(event: Event) {
  if (!props.dismissible) event.preventDefault();
}

function onOutside(event: Event) {
  // Closing a message shown over the page must not close the window too.
  const target = (event as CustomEvent<{ originalEvent: Event }>).detail.originalEvent.target as Element | null;
  if (target?.closest?.('[data-ds-toaster]')) event.preventDefault();
  else keep(event);
}
</script>
