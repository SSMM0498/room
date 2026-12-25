/**
 * What the instructor meant by a change: "Undo", "Paste"…
 *
 * A recording holds the result of every change (see `captureMontage`), which is
 * enough to replay it but not to understand it: a component that vanishes may
 * have been deleted or undone. An intent only names the action; it never
 * changes the workshop, so a missing one harms nothing.
 */
export type CourseIntent =
  | 'undo'
  | 'redo'
  | 'copy'
  | 'paste'
  | 'duplicate'
  | 'delete'
  | 'rotate'
  | 'rotate-ccw'
  | 'example'
  | 'open'
  | 'reset';

type Key = 'mod' | 'shift' | 'delete' | string;

const INTENTS: Record<CourseIntent, { fr: string; en: string; keys?: Key[] }> = {
  'undo': { fr: 'Annuler', en: 'Undo', keys: ['mod', 'Z'] },
  'redo': { fr: 'Rétablir', en: 'Redo', keys: ['mod', 'shift', 'Z'] },
  'copy': { fr: 'Copier', en: 'Copy', keys: ['mod', 'C'] },
  'paste': { fr: 'Coller', en: 'Paste', keys: ['mod', 'V'] },
  'duplicate': { fr: 'Dupliquer', en: 'Duplicate', keys: ['mod', 'D'] },
  'delete': { fr: 'Supprimer', en: 'Delete', keys: ['delete'] },
  'rotate': { fr: 'Pivoter', en: 'Rotate', keys: ['R'] },
  'rotate-ccw': { fr: 'Pivoter dans l’autre sens', en: 'Rotate the other way', keys: ['shift', 'R'] },
  'example': { fr: 'Charger un exemple', en: 'Load an example' },
  'open': { fr: 'Ouvrir un montage', en: 'Open a montage' },
  'reset': { fr: 'Réinitialiser l’établi', en: 'Reset the workbench' },
};

/**
 * The words and the keyboard shortcut of an intent, for the viewer's language
 * and computer (not the instructor's). Null for one this version does not know.
 */
export function describeIntent(intent: string, locale: 'fr' | 'en', mac: boolean): { label: string; keys: string[] } | null {
  if (!Object.hasOwn(INTENTS, intent)) return null;
  const known = INTENTS[intent as CourseIntent];
  const fr = locale === 'fr';
  const names: Record<string, string> = {
    mod: mac ? '⌘' : 'Ctrl',
    shift: mac ? '⇧' : fr ? 'Maj' : 'Shift',
    delete: mac ? '⌫' : fr ? 'Suppr' : 'Del',
  };
  return { label: known[locale], keys: (known.keys ?? []).map(key => names[key] ?? key) };
}
