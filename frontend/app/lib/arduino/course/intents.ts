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
  | 'reset'
  | 'run'
  | 'restart'
  | 'step'
  | 'step-slow'
  | 'step-free'
  | 'step-hold';

/** What a recording shows by itself: nobody has to name it, so older ones have it too. */
export type CourseNotice = 'started' | 'stopped' | 'compile-failed' | 'board-reset' | 'serial-sent' | 'serial-cleared';

type Key = 'mod' | 'shift' | 'delete' | string;

const INTENTS: Record<CourseIntent | CourseNotice, { fr: string; en: string; keys?: Key[] }> = {
  'undo': { fr: 'Annuler', en: 'Undo', keys: ['mod', 'Z'] },
  'redo': { fr: 'Rétablir', en: 'Redo', keys: ['mod', 'shift', 'Z'] },
  'copy': { fr: 'Copier', en: 'Copy', keys: ['mod', 'C'] },
  'paste': { fr: 'Coller', en: 'Paste', keys: ['mod', 'V'] },
  'duplicate': { fr: 'Dupliquer', en: 'Duplicate', keys: ['mod', 'D'] },
  'delete': { fr: 'Supprimer', en: 'Delete', keys: ['delete'] },
  'rotate': { fr: 'Pivoter', en: 'Rotate', keys: ['R'] },
  'rotate-ccw': { fr: 'Pivoter dans l’autre sens', en: 'Rotate the other way', keys: ['shift', 'R'] },
  'example': { fr: 'Charger un exemple', en: 'Load an example' },
  'open': { fr: 'Ouvrir un circuit', en: 'Open a circuit' },
  'reset': { fr: 'Réinitialiser l’établi', en: 'Reset the workbench' },
  'run': { fr: 'Lancer', en: 'Run', keys: ['mod', 'enter'] },
  'restart': { fr: 'Relancer', en: 'Restart', keys: ['mod', 'enter'] },
  'step': { fr: 'Pas à pas', en: 'Step by step' },
  'step-slow': { fr: 'Lecture lente', en: 'Slow reading' },
  'step-free': { fr: 'Continuer', en: 'Continue' },
  'step-hold': { fr: 'S’arrêter à la prochaine ligne', en: 'Stop at the next line' },
  'started': { fr: 'Simulation lancée', en: 'Simulation started' },
  'stopped': { fr: 'Simulation arrêtée', en: 'Simulation stopped' },
  'compile-failed': { fr: 'Le programme ne compile pas', en: 'The program does not compile' },
  'board-reset': { fr: 'Carte redémarrée', en: 'Board reset' },
  'serial-sent': { fr: 'Envoyé au programme', en: 'Sent to the program' },
  'serial-cleared': { fr: 'Moniteur effacé', en: 'Monitor cleared' },
};

/**
 * The words and the keyboard shortcut of an intent, for the viewer's language
 * and computer (not the instructor's). Null for one this version does not know.
 */
export function describeIntent(intent: string, locale: 'fr' | 'en', mac: boolean): { label: string; keys: string[] } | null {
  if (!Object.hasOwn(INTENTS, intent)) return null;
  const known = INTENTS[intent as CourseIntent | CourseNotice];
  const fr = locale === 'fr';
  const names: Record<string, string> = {
    mod: mac ? '⌘' : 'Ctrl',
    shift: mac ? '⇧' : fr ? 'Maj' : 'Shift',
    enter: mac ? '↩' : fr ? 'Entrée' : 'Enter',
    delete: mac ? '⌫' : fr ? 'Suppr' : 'Del',
  };
  return { label: known[locale], keys: (known.keys ?? []).map(key => names[key] ?? key) };
}
