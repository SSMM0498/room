import { isRefused } from '~/lib/arduino/course/unsent';

const RETRY_MS = 20_000;

/**
 * What a learner did and the server did not take: says so once, then tries
 * again regularly and as soon as the network is back.
 */
export function useUnsentWork(options: {
  /** Sends what waits for the open course. Throws when it still fails; `refused` when the server will never take some of it. */
  send: () => Promise<'sent' | 'none' | 'refused'>;
  fr: () => boolean;
  notify: (title: string, description?: string, color?: 'success' | 'error' | 'warning') => void;
}) {
  let told = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let sending = false;

  /** `kept`: the work is safe in this browser. */
  function failed(error: unknown, kept: boolean) {
    console.error('[Course] Could not send the work to the account', error);
    const refused = isRefused(error);
    if (!told) {
      const expired = (error as { statusCode?: number } | null)?.statusCode === 401;
      const why = expired
        ? (options.fr() ? 'Votre session a expiré : reconnectez-vous.' : 'Your session expired: sign in again.')
        : refused
          ? (options.fr() ? 'Le serveur l’a refusé.' : 'The server refused it.')
          : (options.fr() ? 'Le serveur ne répond pas.' : 'The server does not answer.');
      const where = kept && refused
        ? (options.fr() ? 'Votre travail est gardé dans ce navigateur.' : 'Your work is kept in this browser.')
        : kept ? (options.fr() ? 'Votre travail est gardé dans ce navigateur et sera envoyé plus tard.' : 'Your work is kept in this browser and will be sent later.')
        : (options.fr() ? 'Votre travail n’a pas pu être gardé : ne fermez pas cette page.' : 'Your work could not be kept: do not close this page.');
      options.notify(options.fr() ? 'Pas encore enregistré sur votre compte' : 'Not saved on your account yet', `${why} ${where}`, 'warning');
    }
    told = true;
    if (!refused) later();
  }

  function later() {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => void retry(), RETRY_MS);
  }

  async function retry() {
    if (sending) return;
    if (timer) clearTimeout(timer);
    timer = null;
    sending = true;
    try {
      const outcome = await options.send();
      if (outcome === 'sent' && told) options.notify(options.fr() ? 'Travail enregistré sur votre compte' : 'Work saved on your account', undefined, 'success');
      if (outcome !== 'refused') told = false;
    } catch (error) {
      failed(error, true);
    } finally {
      sending = false;
    }
  }

  const onOnline = () => void retry();
  onMounted(() => window.addEventListener('online', onOnline));
  onBeforeUnmount(() => {
    window.removeEventListener('online', onOnline);
    if (timer) clearTimeout(timer);
  });

  return { failed, retry };
}
