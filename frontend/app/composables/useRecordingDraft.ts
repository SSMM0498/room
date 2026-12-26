import { DraftKeeper, findDraft, type DraftRecording, type RecoveredDraft } from '~/lib/arduino/course/drafts';

/** How often the recording in progress is written in the browser. */
const SAVE_EVERY_MS = 2000;
const MIN_DURATION_MS = 1000;

/**
 * Keeps a recording safe until its author has saved it: it is written in the
 * browser as it is made, leaving the page asks first, and a recording left
 * unfinished is offered again at the next visit. Common to both workshops.
 */
export function useRecordingDraft(options: {
  workshop: 'arduino' | 'design';
  /** A recording is being made, or waits to be kept. */
  atRisk: () => boolean;
  /** A recording taken back can be shown now. */
  free: () => boolean;
  /** Shows a recording taken back as one just finished. */
  offer: (draft: RecoveredDraft) => void;
  /** The page is going away in the middle of a recording: takes the last actions and the last sound. */
  wrapUp: () => Promise<void>;
  fr: () => boolean;
  notify: (title: string, description?: string, color?: 'success' | 'error' | 'warning') => void;
}) {
  const route = useRoute();
  let keeper: { release: () => void | Promise<void>; drop: () => Promise<void> } | null = null;
  let making: DraftKeeper | null = null;
  let lastSave = 0;
  let warned = false;

  function failed(error: unknown) {
    console.error('[Recording draft] Could not write the draft', error);
    if (warned) return;
    warned = true;
    options.notify(
      options.fr() ? 'Pas de copie de secours' : 'No safety copy',
      options.fr()
        ? 'Le navigateur refuse de garder l’enregistrement au fur et à mesure. Ne fermez pas cette page avant de l’avoir gardé.'
        : 'The browser refuses to keep the recording as it is made. Do not close this page before keeping it.',
      'warning',
    );
  }

  function begin(recording: () => DraftRecording, about: { soundType: string; retake: unknown; live: () => boolean }) {
    making = new DraftKeeper({ workshop: options.workshop, recording, ...about });
    keeper = making;
    lastSave = performance.now();
    warned = false;
  }

  /** To call a few times a second while recording. */
  function tick() {
    if (!making || performance.now() - lastSave < SAVE_EVERY_MS) return;
    lastSave = performance.now();
    void making.save().catch(failed);
  }

  /** The recording is over: its end is written too, and the draft stays until the author decides. */
  async function finish(): Promise<void> {
    const done = making;
    making = null;
    await done?.save(true).catch(failed);
  }

  /** The recording was kept or thrown away. */
  function drop() {
    const done = keeper;
    keeper = null;
    making = null;
    void done?.drop().catch(error => console.error('[Recording draft] Could not delete the draft', error));
  }

  async function offerLast() {
    // The page was opened for something else: the draft waits for the next visit.
    if (route.query.course || route.query.live) return;
    try {
      const found = await findDraft(options.workshop, MIN_DURATION_MS);
      if (!found) return;
      if (gone || !options.free()) {
        found.release();
        return;
      }
      keeper = found;
      options.offer(found);
      options.notify(
        options.fr() ? 'Enregistrement retrouvé' : 'Recording found again',
        options.fr()
          ? 'La page s’était fermée avant que vous l’ayez gardé. Gardez-le ou jetez-le.'
          : 'The page closed before you kept it. Keep it or discard it.',
        'success',
      );
    } catch (error) {
      console.error('[Recording draft] Could not read the drafts', error);
    }
  }

  function onBeforeUnload(event: BeforeUnloadEvent) {
    if (!options.atRisk()) return;
    void making?.save(true).catch(failed);
    event.preventDefault();
    // Older browsers only look at this.
    event.returnValue = '';
  }

  onBeforeRouteLeave(() => {
    if (!options.atRisk()) return true;
    return window.confirm(options.fr()
      ? 'Un enregistrement n’est pas encore gardé. Quitter la page ? Il vous sera proposé à votre retour dans l’atelier.'
      : 'A recording is not kept yet. Leave the page? It will be offered to you when you come back to the workshop.');
  });

  let gone = false;
  onMounted(() => {
    window.addEventListener('beforeunload', onBeforeUnload);
    void offerLast();
  });
  onBeforeUnmount(() => {
    gone = true;
    window.removeEventListener('beforeunload', onBeforeUnload);
    const left = keeper;
    if (!left) return;
    void (making ? options.wrapUp().then(finish) : Promise.resolve())
      .catch(failed)
      .finally(() => left.release());
  });

  return { begin, sound: (chunk: Blob, until: number) => making?.addSound(chunk, until), tick, finish, drop };
}
