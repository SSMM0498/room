<template>
  <form novalidate @submit.prevent="onSubmit"><slot /></form>
</template>

<script setup lang="ts" generic="S extends ZodTypeAny">
import type { output, ZodTypeAny } from 'zod';
import type { DsFormError, DsFormSubmitEvent } from '~/utils/ds';

/** A form checked by a zod schema: `submit` is only sent once the values are valid. */
const props = defineProps<{ schema: S; state: object }>();
const emit = defineEmits<{ submit: [event: DsFormSubmitEvent<output<S>>] }>();

const errors = ref<DsFormError[]>([]);

async function check(): Promise<{ data?: output<S>; errors: DsFormError[] }> {
  const result = await props.schema.safeParseAsync(toRaw(props.state));
  if (result.success) return { data: result.data, errors: [] };
  return { errors: result.error.issues.map(issue => ({ name: issue.path.join('.'), message: issue.message })) };
}

async function validateField(name: string, kind: 'blur' | 'input') {
  // While typing, only an error already on screen is looked at again.
  if (kind === 'input' && !errors.value.some(e => e.name === name)) return;
  // The parent's state follows the input at the end of this tick.
  await nextTick();
  const found = (await check()).errors.filter(e => e.name === name);
  errors.value = [...errors.value.filter(e => e.name !== name), ...found];
}

async function onSubmit(event: Event) {
  const result = await check();
  errors.value = result.errors;
  if (!result.errors.length) emit('submit', Object.assign(event as SubmitEvent, { data: result.data as output<S> }));
}

provide(DS_FORM_KEY, { errors, validateField });

defineExpose({
  clear: () => { errors.value = []; },
  setErrors: (list: DsFormError[]) => { errors.value = list; },
});
</script>
