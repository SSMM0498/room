<template>
  <!-- The avatar of the account, made of three choices. With `bare` it is shown elsewhere, and the slot takes the buttons. -->
  <div class="flex flex-col sm:flex-row items-start gap-6">
    <div v-if="!bare" class="flex sm:flex-col items-center gap-3">
      <DsAvatar :face="face" alive :alt="$t('settings.face.title')" class="size-28" data-testid="face-preview" />
      <DsButton size="sm" variant="outline" color="neutral" icon="i-ri-shuffle-line" @click="shuffle">{{ $t('settings.face.random') }}</DsButton>
    </div>
    <div class="flex flex-col gap-4 min-w-0">
      <div class="flex flex-col gap-2">
        <span class="text-sm font-semibold">{{ $t('settings.face.color') }}</span>
        <CatalogColorPicker :model-value="face.color" :fallback="face.color" :label="$t('settings.face.color')" @update:model-value="$event && change({ color: $event })" />
      </div>
      <div v-for="part in PARTS" :key="part.key" class="flex flex-col gap-2">
        <span class="text-sm font-semibold">{{ $t(`settings.face.${part.key}`) }}</span>
        <div role="radiogroup" :aria-label="$t(`settings.face.${part.key}`)" class="flex flex-wrap gap-2.5">
          <label
            v-for="value in part.values" :key="value" :title="$t(`settings.face.${part.key}_${value}`)"
            class="relative rounded-[32%] cursor-pointer transition hover:scale-110 has-checked:ring-2 has-checked:ring-offset-2 ring-primary ring-offset-(--ds-bg) has-focus-visible:ring-3"
          >
            <input
              type="radio" class="absolute inset-0 opacity-0 cursor-pointer" :name="id + part.key" :value="value" :checked="face[part.key] === value"
              :aria-label="$t(`settings.face.${part.key}_${value}`)" @change="change({ [part.key]: value })">
            <DsAvatar :face="{ ...face, [part.key]: value }" class="block size-11 pointer-events-none" />
          </label>
        </div>
      </div>
      <slot :shuffle="shuffle" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { COURSE_COLORS, FACE_EYES, FACE_MOUTHS, type Face } from '#shared/types/school';

defineProps<{ bare?: boolean }>();
const face = defineModel<Face>({ required: true });
const id = useId();
const PARTS = [{ key: 'eyes', values: FACE_EYES }, { key: 'mouth', values: FACE_MOUTHS }] as const;

const change = (part: Partial<Face>) => { face.value = { ...face.value, ...part }; };

function anyOf<T>(values: readonly T[]) {
  return values[Math.floor(Math.random() * values.length)]!;
}
const shuffle = () => { face.value = { color: anyOf(COURSE_COLORS), eyes: anyOf(FACE_EYES), mouth: anyOf(FACE_MOUTHS) }; };
</script>
