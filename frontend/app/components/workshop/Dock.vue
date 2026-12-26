<template>
  <div class="max-lg:hidden absolute inset-0 z-20 pointer-events-none" :inert="locked">
    <div class="absolute left-4 top-19 bottom-4 flex flex-col justify-center">
      <div
        ref="bar" class="max-h-full overflow-y-auto [scrollbar-width:none] flex flex-col items-center gap-1 p-2 rounded-[28px] border border-default bg-default shadow-pop pointer-events-auto" data-testid="workshop-dock"
      >
        <slot />
        <workshop-dock-piece :title="open ? closeLabel : moreLabel" :aria-expanded="open" class="bg-elevated hover:bg-accented" data-testid="workshop-more" @click="open = !open">
          <Icon :name="open ? 'i-ri-close-line' : 'i-ri-apps-2-add-line'" class="size-6" />
        </workshop-dock-piece>
        <span class="h-px w-8 my-2 shrink-0 bg-elevated" />
        <slot name="end" />
      </div>
    </div>

    <div class="absolute bottom-4 flex items-center" :style="{ top: `${tray.top}px`, right: `${right}px`, left: `${tray.left}px` }">
      <!-- Out of sight while a piece is carried from it, but still there: the browser would drop the piece. -->
      <div
        v-show="open || pointed" ref="trayBox" class="w-full max-w-[600px] max-h-full flex flex-col rounded-card border border-default bg-default shadow-pop overflow-hidden"
        :class="carrying ? 'opacity-0' : 'pointer-events-auto'" data-testid="workshop-tray"
      >
        <slot name="tray" />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
/**
 * The pieces at hand, along the left side of a workshop, with what runs or changes them
 * (`end`), and a tray beside it for all the others.
 */
const props = defineProps<{
  /** Where the tray opens, and what the panels take on the right. */
  tray: { top: number; left: number };
  right: number;
  /** A course is watched: the dock is there to be seen. */
  locked?: boolean;
  /** The instructor's pointer is in the tray. */
  pointed?: boolean;
  /** A piece is on its way to the workbench. */
  carrying?: boolean;
  moreLabel: string;
  closeLabel: string;
}>();
const open = defineModel<boolean>('open', { default: false });

const bar = ref<HTMLElement | null>(null);
const trayBox = ref<HTMLElement | null>(null);
// While it is locked it stays as it is: the recording is paused, and goes on from there.
const close = () => { if (!props.locked) open.value = false; };
onClickOutside(trayBox, close, { ignore: [bar] });
onKeyStroke('Escape', close);
</script>
