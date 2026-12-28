<template>
  <!-- Says that a list has nothing yet, with what to do about it (the slot) and three ways to
       go on: cards fanned out at the bottom, cut by the edge. The slot `picture` draws the top of a card. -->
  <div class="empty flex flex-col items-center rounded-card bg-elevated/60 text-center overflow-hidden" :class="cards || pending ? 'pt-12' : 'py-12'">
    <div class="flex flex-col items-center gap-4 px-6">
      <span class="grid place-items-center size-14 rounded-full bg-default shadow-card"><Icon :name="icon" class="size-6 text-muted" /></span>
      <p class="text-muted max-w-md">{{ text }}</p>
      <slot />
    </div>
    <ul v-if="cards?.length || pending" class="fan" data-testid="empty-cards">
      <template v-if="pending"><li v-for="n in 3" :key="n" class="card"><DsSkeleton class="size-full" /></li></template>
      <template v-else>
        <li v-for="card in cards!.slice(0, 3)" :key="card.id" class="card">
          <component
            :is="card.to ? NuxtLink : 'button'" :to="card.to" :type="card.to ? undefined : 'button'"
            class="flex flex-col size-full rounded-card bg-default shadow-card hover:shadow-card-hover overflow-hidden text-left outline-none cursor-pointer focus-visible:ring-3 focus-visible:ring-primary"
            @click="card.to || emit('choose', card.id)"
          >
            <span class="picture grid place-items-center w-full shrink-0 overflow-hidden" :style="{ backgroundColor: card.bg, color: card.ink }">
              <slot name="picture" :card="card"><Icon :name="card.icon ?? icon" class="size-9" /></slot>
            </span>
            <span class="flex flex-col gap-1 p-2.5 sm:p-4">
              <span class="text-sm sm:text-lg font-extrabold leading-tight line-clamp-2 break-words">{{ card.title }}</span>
              <span v-if="card.text" class="hidden sm:line-clamp-2 text-sm text-muted">{{ card.text }}</span>
            </span>
          </component>
        </li>
      </template>
    </ul>
  </div>
</template>

<script setup lang="ts">
import { NuxtLink } from '#components';
import type { DsEmptyCard } from '~/utils/ds';

withDefaults(defineProps<{ text: string; icon?: string; cards?: DsEmptyCard[]; pending?: boolean }>(), { icon: 'i-ri-inbox-line', cards: undefined });
/** A card without a link was pressed. */
const emit = defineEmits<{ choose: [id: string] }>();
</script>

<style scoped>
.empty { container-type: inline-size; }
.fan {
  --w: min(15rem, 31cqw);
  --lift: 0px;
  position: relative;
  width: 100%;
  height: clamp(9.5rem, 32cqw, 15.5rem);
  margin-top: clamp(1.5rem, 5cqw, 3rem);
}
.card {
  position: absolute;
  top: 0;
  left: calc(50% - var(--w) / 2);
  width: var(--w);
  height: calc(var(--w) * 1.7);
  z-index: 1;
  transform: translateY(var(--lift));
  transition: transform 0.25s ease;
}
.card:nth-child(1) { z-index: 0; transform: translate(-101%, calc(18% + var(--lift))) rotate(-14deg); }
.card:nth-child(3) { z-index: 0; transform: translate(101%, calc(18% + var(--lift))) rotate(14deg); }
.card:hover, .card:focus-within { --lift: -0.75rem; }
.picture { height: calc(var(--w) * 0.45); }
@media (prefers-reduced-motion: reduce) { .card { transition: none; } }
</style>
