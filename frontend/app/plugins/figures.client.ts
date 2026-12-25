/**
 * Tells our own server which pages are opened and which errors are met. No cookie,
 * no other company; nothing is said about visits by a browser that asks not to be
 * followed. Off during development.
 */
export default defineNuxtPlugin((nuxtApp) => {
  if (import.meta.dev) return;
  const send = (route: 'visits' | 'errors', body: object) => {
    // `keepalive`: sent even when the page is being left.
    void fetch(`/api/${route}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), keepalive: true }).catch(() => undefined);
  };

  const sent = new Set<string>();
  const report = (error: unknown) => {
    const { name, message, stack, statusCode, status } = (error && typeof error === 'object' ? error : { message: String(error) }) as Record<string, unknown>;
    // A refusal of the server is an answer; one of its failures is already known there. A request cut by leaving the page is nothing.
    if (statusCode || status || name === 'AbortError' || name === 'FetchError') return;
    const text = `${typeof name === 'string' ? `${name}: ` : ''}${String(message ?? '')}`;
    // Extensions of the browser, and noise that harms nobody.
    if (!message || /ResizeObserver loop|^Script error|Failed to fetch|Load failed|NetworkError/.test(text) || /(chrome|moz|safari-web)-extension:/.test(String(stack))) return;
    if (sent.size >= 10 || sent.has(text)) return;
    sent.add(text);
    send('errors', { message: text.slice(0, 500), stack: String(stack ?? '').slice(0, 4000), place: window.location.pathname });
  };
  window.addEventListener('error', event => report(event.error ?? event.message));
  window.addEventListener('unhandledrejection', event => report(event.reason));
  nuxtApp.hook('vue:error', report);
  nuxtApp.hook('app:error', report);

  const quiet = navigator.doNotTrack === '1' || (navigator as { globalPrivacyControl?: boolean }).globalPrivacyControl === true;
  if (quiet) return;
  let last = '';
  let from = document.referrer;
  useRouter().afterEach((to, _from, failure) => {
    if (failure || to.path === last) return;
    last = to.path;
    // Only which kind of page: a course or a live, never which montage.
    const use = ['live', 'course'].find(key => to.query[key]);
    send('visits', { page: use ? `${to.path}?${use}` : to.path, from });
    from = '';
  });
});
