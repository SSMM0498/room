import type { DesignItem, Vec3 } from '../../types/design';

/**
 * Electronic parts at their real size, to design around: a template is shown in
 * the model and never printed. Each is described with the shapes of the
 * workshop, in its own frame, centred on the origin.
 */
export interface DesignTemplate {
  ref: string;
  nameFr: string;
  nameEn: string;
  /** The room it takes: what `parts` fill. */
  size: Vec3;
  /** What it is made of. Ids are only unique inside the template. */
  parts: DesignItem[];
}

export const TEMPLATES: DesignTemplate[] = [];

export function templateOf(ref: string | undefined): DesignTemplate | undefined {
  return TEMPLATES.find(template => template.ref === ref);
}

export const TEMPLATE_REFS: ReadonlySet<string> = new Set(TEMPLATES.map(template => template.ref));
