import type { RouteLocationRaw } from 'vue-router';
import { extendTailwindMerge } from 'tailwind-merge';

/**
 * Shared pieces of the rOOm design system: the class helper, the scales every
 * component follows, and the types of the data-driven ones (menus, tabs…).
 * The components are in app/components/ds, the tokens in assets/css/main.css,
 * and everything can be seen at /design-system.
 */

export type DsColor = 'primary' | 'neutral' | 'success' | 'warning' | 'error' | 'info';
export type DsSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';
export type DsClass = string | false | null | undefined | Record<string, boolean> | DsClass[];

const merge = extendTailwindMerge({
  extend: { theme: { radius: ['card', 'pill'], shadow: ['card', 'card-hover', 'pop'] } },
});

function flatten(value: DsClass): string {
  if (!value) return '';
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value.map(flatten).filter(Boolean).join(' ');
  return Object.keys(value).filter(key => value[key]).join(' ');
}

/** Joins classes; a later one wins over an earlier one that sets the same thing. */
export const cn = (...classes: DsClass[]): string => merge(flatten(classes));

/** Soft surface of each colour, shared by tags, alerts and toasts. */
export const DS_SOFT: Record<DsColor, string> = {
  primary: 'bg-primary/12 text-primary-ink',
  neutral: 'bg-elevated text-default',
  success: 'bg-success/12 text-success-ink',
  warning: 'bg-warning/15 text-warning-ink',
  error: 'bg-error/10 text-error-ink',
  info: 'bg-info/12 text-info-ink',
};

export const DS_SOLID: Record<DsColor, string> = {
  primary: 'bg-primary text-white',
  neutral: 'bg-inverted text-inverted',
  success: 'bg-success text-white',
  warning: 'bg-warning text-white',
  error: 'bg-error text-white',
  info: 'bg-info text-white',
};

/** The box shared by every field one types or picks in. */
export const DS_FIELD
  = 'w-full border border-field bg-default text-default placeholder:text-dimmed transition-colors outline-none '
    + 'hover:border-field-hover focus-visible:border-primary focus-visible:ring-3 focus-visible:ring-primary/20 '
    + 'disabled:opacity-50 disabled:cursor-not-allowed aria-invalid:border-error aria-invalid:focus-visible:ring-error/20';

export const DS_FIELD_SIZE: Record<DsSize, string> = {
  xs: 'h-7 px-2.5 text-xs rounded-lg',
  sm: 'h-8 px-3 text-sm rounded-lg',
  md: 'h-10 px-3.5 text-sm rounded-xl',
  lg: 'h-11 px-4 text-base rounded-xl',
  xl: 'h-12 px-4 text-base rounded-xl',
};

/** Under 16px, iPhones zoom the page when something is typed in a field: the size of the forms is larger on a phone. */
export const DS_FIELD_TYPED = 'max-sm:text-base';

/** The floating surface of menus, lists and popovers. */
export const DS_POPUP
  = 'z-[80] rounded-2xl border border-default bg-default text-default shadow-pop outline-none '
    + 'data-[state=open]:animate-ds-pop';

export interface DsMenuItem {
  label: string;
  /** `label` shows the text as a heading instead of an action. */
  type?: 'item' | 'label';
  icon?: string;
  to?: RouteLocationRaw;
  disabled?: boolean;
  onSelect?: (event: Event) => void;
}

export interface DsTabItem { label: string; value?: string; icon?: string; slot?: string }

export interface DsOption<T = string> { label: string; value: T; description?: string; icon?: string; disabled?: boolean }

export interface DsFormError { name: string; message: string }

/** The submit event of DsForm, with the values as the schema returned them. */
export type DsFormSubmitEvent<T> = SubmitEvent & { data: T };

/** One of the three cards of an empty list (`<DsEmpty>`). Without `to`, pressing it emits `choose`. */
export interface DsEmptyCard { id: string; title: string; text?: string; to?: string; icon?: string; bg?: string; ink?: string }
