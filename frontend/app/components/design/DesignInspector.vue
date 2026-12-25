<template>
  <div class="text-xs">
    <template v-if="item">
      <div class="px-3 py-2 border-b border-gray-200 dark:border-gray-800 space-y-2">
        <div class="flex items-center gap-1.5">
          <Icon :name="iconOf(item)" class="size-4 shrink-0 text-gray-500" />
          <DsInput
            :model-value="item.name ?? ''" size="xs" class="flex-1 min-w-0" :maxlength="60" :disabled="readonly"
            :placeholder="nameOf(item)" data-testid="design-name"
            @change="(event: Event) => emit('edit', item!.id, (it) => { const name = (event.target as HTMLInputElement).value.trim().slice(0, 60); if (name) it.name = name; else delete it.name; })"
          />
          <DsButton
            size="xs" variant="ghost" color="neutral" :disabled="readonly"
            :icon="item.locked ? 'i-ri-lock-line' : 'i-ri-lock-unlock-line'"
            :title="item.locked ? (fr ? 'Déverrouiller' : 'Unlock') : (fr ? 'Verrouiller' : 'Lock')"
            data-testid="design-lock"
            @click="emit('edit', item.id, (it) => { if (it.locked) delete it.locked; else it.locked = true; })"
          />
        </div>

        <div v-if="item.kind !== 'template'" class="flex items-center gap-1">
          <DsButton
            size="xs" :variant="item.hole ? 'ghost' : 'solid'" :color="item.hole ? 'neutral' : 'primary'" :disabled="locked" class="flex-1"
            data-testid="design-solid" @click="emit('edit', item.id, (it) => { delete it.hole; it.color ??= DESIGN_COLORS[0]; })"
          >
            {{ fr ? 'Solide' : 'Solid' }}
          </DsButton>
          <DsButton
            size="xs" :variant="item.hole ? 'solid' : 'ghost'" :color="item.hole ? 'primary' : 'neutral'" :disabled="locked" class="flex-1"
            data-testid="design-hole" @click="emit('edit', item.id, (it) => { it.hole = true; })"
          >
            {{ fr ? 'Trou' : 'Hole' }}
          </DsButton>
        </div>

        <div v-if="!item.hole && item.kind !== 'template'" class="flex flex-wrap gap-1">
          <button
            v-for="color in DESIGN_COLORS" :key="color" type="button" :disabled="locked"
            class="size-5 rounded-full border border-gray-300 dark:border-gray-600 disabled:opacity-50"
            :class="{ 'ring-2 ring-primary ring-offset-1 dark:ring-offset-gray-900': item.color === color }"
            :style="{ background: color }" :aria-label="color"
            @click="emit('edit', item.id, (it) => { it.color = color; })"
          />
        </div>
      </div>

      <div class="px-3 py-2 space-y-2 border-b border-gray-200 dark:border-gray-800">
        <div v-for="row in rows" :key="row.field">
          <p class="mb-1 font-semibold text-gray-500">{{ row.label }}</p>
          <div class="grid grid-cols-3 gap-1">
            <label v-for="(axis, index) in AXES" :key="axis" class="flex items-center gap-1">
              <span class="w-3 font-mono font-bold" :class="AXIS_COLORS[index]">{{ axis }}</span>
              <DsNumberInput
                :model-value="row.values[index]" size="xs" class="w-full min-w-0 px-1.5" :step="row.step" :min="row.min" :max="row.max"
                :disabled="locked || row.fixed" :data-testid="`design-${row.field}-${axis.toLowerCase()}`"
                @update:model-value="(value: number | undefined) => set(row.field, index, value)"
              />
            </label>
          </div>
        </div>

        <label v-if="item.kind === 'text'" class="block">
          <span class="block mb-1 font-semibold text-gray-500">{{ fr ? 'Ce qui est écrit' : 'What is written' }}</span>
          <DsInput
            :model-value="item.props?.text ?? ''" size="xs" class="w-full" :maxlength="MAX_DESIGN_TEXT" :disabled="locked" data-testid="design-text"
            @change="(event: Event) => write((event.target as HTMLInputElement).value)"
          />
        </label>
        <label v-if="item.kind === 'cylinder' || item.kind === 'cone' || item.kind === 'tube'" class="flex items-center justify-between gap-2">
          <span class="text-gray-500">{{ fr ? 'Côtés (0 = rond)' : 'Sides (0 = round)' }}</span>
          <DsNumberInput
            :model-value="item.props?.sides ?? 0" size="xs" class="w-16 px-1.5" :min="0" :max="64" :disabled="locked" data-testid="design-sides"
            @update:model-value="(value: number | undefined) => prop('sides', value === undefined || value < 3 ? 0 : Math.round(value))"
          />
        </label>
        <label v-if="item.kind === 'tube'" class="flex items-center justify-between gap-2">
          <span class="text-gray-500">{{ fr ? 'Épaisseur (mm)' : 'Wall (mm)' }}</span>
          <DsNumberInput
            :model-value="item.props?.wall ?? 2" size="xs" class="w-16 px-1.5" :min="0.4" :max="500" :step="0.5" :disabled="locked" data-testid="design-wall"
            @update:model-value="(value: number | undefined) => prop('wall', value ?? 2)"
          />
        </label>
        <label v-if="item.kind === 'cone'" class="flex items-center justify-between gap-2">
          <span class="text-gray-500">{{ fr ? 'Sommet (%)' : 'Top (%)' }}</span>
          <DsNumberInput
            :model-value="Math.round((item.props?.top ?? 0) * 100)" size="xs" class="w-16 px-1.5" :min="0" :max="100" :step="5" :disabled="locked" data-testid="design-top"
            @update:model-value="(value: number | undefined) => prop('top', (value ?? 0) / 100)"
          />
        </label>
      </div>

      <div v-if="openings.length" class="px-3 py-2 border-b border-gray-200 dark:border-gray-800 space-y-1.5" data-testid="design-openings">
        <p class="font-semibold text-gray-500">{{ fr ? 'Ouvertures à percer' : 'Openings to dig' }}</p>
        <p class="text-[11px] leading-snug text-gray-500">
          {{ fr ? 'Ajoute le trou à sa place. Groupez-le ensuite avec votre boîtier.' : 'Adds the hole in its place. Then group it with your enclosure.' }}
        </p>
        <div class="flex flex-wrap gap-1">
          <DsButton
            v-for="opening in openings" :key="opening.id" size="xs" variant="soft" color="neutral" :disabled="readonly"
            :data-testid="`design-opening-${opening.id}`" @click="emit('opening', opening.id)"
          >
            {{ fr ? opening.nameFr : opening.nameEn }}
          </DsButton>
          <DsButton v-if="openings.length > 1" size="xs" variant="soft" :disabled="readonly" data-testid="design-opening-all" @click="emit('opening', undefined)">
            {{ fr ? 'Toutes' : 'All' }}
          </DsButton>
        </div>
      </div>
    </template>

    <div v-else-if="count > 1" class="px-3 py-2 border-b border-gray-200 dark:border-gray-800 text-gray-500">
      {{ fr ? `${count} objets sélectionnés` : `${count} objects selected` }}
    </div>
    <div v-else class="px-3 py-3 border-b border-gray-200 dark:border-gray-800 text-gray-500">
      {{ fr ? 'Cliquez un objet pour voir ses cotes.' : 'Click an object to see its dimensions.' }}
    </div>
  </div>
</template>

<script setup lang="ts">
import type { DesignItem, Vec3 } from '~/types/design';
import { DESIGN_COLORS, MAX_DESIGN_SIZE, MAX_DESIGN_TEXT, MIN_DESIGN_SIZE } from '~/types/design';
import { shapeOf } from '~/lib/design/model';
import { templateOf } from '~/lib/design/templates';
import { setText } from '~/lib/design/text';

/** The panel of the picked object: its name, what it is, its size, place and angles. */
const props = defineProps<{ item: DesignItem | null; count: number; locale: 'fr' | 'en'; readonly?: boolean }>();
const emit = defineEmits<{
  edit: [id: string, change: (item: DesignItem) => void];
  /** Add the hole of this opening of the picked template, or all of them. */
  opening: [id: string | undefined];
}>();

const openings = computed(() => (props.item?.kind === 'template' ? templateOf(props.item.props?.ref)?.openings ?? [] : []));

const fr = computed(() => props.locale === 'fr');
const locked = computed(() => props.readonly || !!props.item?.locked);
const AXES = ['X', 'Y', 'Z'] as const;
const AXIS_COLORS = ['text-red-500', 'text-green-600', 'text-blue-500'];

type Field = 'size' | 'pos' | 'rot';
const rows = computed(() => {
  const item = props.item;
  if (!item) return [];
  return [
    { field: 'size' as Field, label: fr.value ? 'Taille (mm)' : 'Size (mm)', values: item.size, step: 1, min: MIN_DESIGN_SIZE, max: MAX_DESIGN_SIZE, fixed: item.kind === 'template' },
    { field: 'pos' as Field, label: fr.value ? 'Centre (mm)' : 'Centre (mm)', values: item.pos, step: 1, min: undefined, max: undefined, fixed: false },
    { field: 'rot' as Field, label: fr.value ? 'Rotation (°)' : 'Rotation (°)', values: item.rot, step: 15, min: -360, max: 360, fixed: false },
  ];
});

function set(field: Field, axis: number, value: number | undefined) {
  if (value === undefined || !props.item) return;
  emit('edit', props.item.id, (item) => {
    const next = [...item[field]] as Vec3;
    next[axis] = value;
    item[field] = next;
  });
}

/** An empty text would leave nothing to pick: the one before stays. */
function write(text: string) {
  if (props.item && text.trim()) emit('edit', props.item.id, item => setText(item, text.trim()));
}

function prop(name: 'sides' | 'wall' | 'top', value: number) {
  if (!props.item) return;
  emit('edit', props.item.id, (item) => {
    item.props = { ...item.props, [name]: value };
  });
}

function nameOf(item: DesignItem): string {
  if (item.kind === 'group') return fr.value ? 'Groupe' : 'Group';
  if (item.kind === 'template') {
    const template = templateOf(item.props?.ref);
    return (fr.value ? template?.nameFr : template?.nameEn) ?? 'Gabarit';
  }
  const shape = shapeOf(item.kind);
  return (fr.value ? shape?.nameFr : shape?.nameEn) ?? item.kind;
}

function iconOf(item: DesignItem): string {
  return item.kind === 'group' ? 'i-ri-stack-line' : item.kind === 'template' ? 'i-ri-cpu-line' : shapeOf(item.kind)?.icon ?? 'i-ri-box-3-line';
}
</script>
