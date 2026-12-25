import type { InjectionKey, Ref } from 'vue';
import type { DsFormError } from '~/utils/ds';

interface FieldContext {
  id: string;
  labelId: string;
  /** Id of the hint or error text, when there is one. */
  describedBy: Ref<string | undefined>;
  invalid: Ref<boolean>;
  /** Tells the form that the user left, or changed, the field. */
  touch: (kind: 'blur' | 'input') => void;
}

interface FormContext {
  errors: Ref<DsFormError[]>;
  validateField: (name: string, kind: 'blur' | 'input') => void;
}

export const DS_FIELD_KEY: InjectionKey<FieldContext> = Symbol('ds-field');
export const DS_FORM_KEY: InjectionKey<FormContext> = Symbol('ds-form');

/** What a control reads from the DsField around it: its id, its error state. */
export function useDsField() {
  const field = inject(DS_FIELD_KEY, null);
  const attrs = computed(() => ({
    'id': field?.id,
    'aria-describedby': field?.describedBy.value,
    'aria-invalid': field?.invalid.value || undefined,
  }));
  return { field, attrs };
}
