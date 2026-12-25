<template>
  <div class="flex flex-col gap-1.5">
    <div v-if="label || hint || $slots.hint" class="flex items-baseline justify-between gap-3">
      <label v-if="label" :id="labelId" :for="id" class="text-sm font-semibold">
        {{ label }}<span v-if="required" class="text-error" aria-hidden="true"> *</span>
      </label>
      <span v-if="hint || $slots.hint" :id="`${id}-hint`" class="text-xs text-muted"><slot name="hint">{{ hint }}</slot></span>
    </div>
    <slot />
    <p v-if="message" :id="`${id}-error`" class="text-sm text-error-ink">{{ message }}</p>
  </div>
</template>

<script setup lang="ts">
/** A label, its hint and its error around one control. Inside a DsForm, `name` links it to the schema. */
const props = defineProps<{ label?: string; hint?: string; name?: string; required?: boolean; error?: string }>();
const slots = useSlots();

const id = useId();
const labelId = `${id}-label`;
const form = inject(DS_FORM_KEY, null);

const message = computed(() => props.error || (props.name && form?.errors.value.find(e => e.name === props.name)?.message) || '');

provide(DS_FIELD_KEY, {
  id,
  labelId,
  invalid: computed(() => !!message.value),
  describedBy: computed(() => (message.value ? `${id}-error` : props.hint || slots.hint ? `${id}-hint` : undefined)),
  touch: (kind) => { if (props.name) form?.validateField(props.name, kind); },
});
</script>
