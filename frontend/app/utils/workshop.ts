import type { Workshop } from '#shared/types/school';

/** Where a montage opens: the 3D workshop for a model, the Arduino one for a circuit. */
export function montagePath(montage: { id: string; workshop: Workshop }): string {
  return montage.workshop === 'design' ? `/design?model=${montage.id}` : `/arduino?montage=${montage.id}`;
}

export function workshopIcon(workshop: Workshop): string {
  return workshop === 'design' ? 'i-ri-box-3-line' : 'i-ri-cpu-line';
}

/** The page of the workshop that plays a course: `/arduino` or `/design`. */
export function workshopPath(workshop: Workshop | undefined): string {
  return workshop === 'design' ? '/design' : '/arduino';
}

/** When an announced live begins, in the time of the reader. */
export const liveDate = (iso: string, locale: string): string =>
  new Date(iso).toLocaleString(locale, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
