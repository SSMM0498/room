<template>
  <div role="radiogroup" :aria-labelledby="context?.labelId" class="flex flex-col gap-2.5">
    <label
      v-for="item in items"
      :key="item.value"
      class="flex items-start gap-2.5 w-fit cursor-pointer text-sm has-disabled:opacity-50 has-disabled:cursor-not-allowed"
    >
      <input
        type="radio"
        :name="name"
        :value="item.value"
        :checked="model === item.value"
        :disabled="disabled || item.disabled"
        class="appearance-none size-5 shrink-0 rounded-full border-2 border-field bg-default cursor-pointer transition checked:border-[6px] checked:border-primary outline-none focus-visible:ring-3 focus-visible:ring-primary/35"
        @change="model = item.value"
      >
      <span>
        <span class="font-medium">{{ item.label }}</span>
        <span v-if="item.description" class="block text-muted">{{ item.description }}</span>
      </span>
    </label>
  </div>
</template>

<script setup lang="ts" generic="T extends string">
import type { DsOption } from '~/utils/ds';

defineProps<{ items: DsOption<T>[]; disabled?: boolean }>();
const model = defineModel<T>({ required: true });
const name = useId();
const { field: context } = useDsField();
</script>
