<template>
  <DropdownMenuRoot :modal="false">
    <DropdownMenuTrigger as-child><slot /></DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent
        :align="align"
        :side-offset="8"
        :collision-padding="8"
        :class="cn(DS_POPUP, 'min-w-48 max-w-80 max-h-[var(--reka-dropdown-menu-content-available-height)] overflow-y-auto p-1.5')"
      >
        <template v-for="(group, g) in items" :key="g">
          <DropdownMenuSeparator v-if="g > 0" class="my-1.5 h-px bg-elevated" />
          <template v-for="(item, i) in group" :key="i">
            <DropdownMenuLabel v-if="item.type === 'label'" class="px-3 py-2 text-sm font-semibold truncate">{{ item.label }}</DropdownMenuLabel>
            <DropdownMenuItem
              v-else
              :as="item.to ? NuxtLink : 'button'"
              v-bind="item.to ? { to: item.to } : { type: 'button' }"
              :disabled="item.disabled"
              class="flex items-center gap-2.5 w-full rounded-xl px-3 py-2 text-sm text-left cursor-pointer outline-none data-[highlighted]:bg-elevated data-[disabled]:opacity-50 data-[disabled]:pointer-events-none"
              @select="item.onSelect?.($event)"
            >
              <Icon v-if="item.icon" :name="item.icon" class="size-4 shrink-0 text-muted" />
              <span class="truncate">{{ item.label }}</span>
            </DropdownMenuItem>
          </template>
        </template>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>

<script setup lang="ts">
import { DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuPortal, DropdownMenuRoot, DropdownMenuSeparator, DropdownMenuTrigger } from 'reka-ui';
import type { DsMenuItem } from '~/utils/ds';
import { NuxtLink } from '#components';

/** A menu under its trigger (the default slot); a line separates the groups. */
withDefaults(defineProps<{ items: DsMenuItem[][]; align?: 'start' | 'center' | 'end' }>(), { align: 'center' });
</script>
