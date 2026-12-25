import { FetchError } from 'ofetch';

/**
 * Gathers the errors of the server, and writes the figures that wait in memory
 * (audience.ts, site-errors.ts). The pages rendered on Vercel have no database:
 * they send their errors to the server of the API.
 */
export default defineNitroPlugin((nitro) => {
  const elsewhere = useRuntimeConfig().public.LIVE_ORIGIN;

  nitro.hooks.hook('error', async (error, { event }) => {
    // Refusals (401, 404, 429…) are answers, not errors.
    const status = (error as { statusCode?: number }).statusCode;
    if (status && status < 500) return;
    const cause = error.cause instanceof Error ? error.cause : error;
    const raw = { message: `${cause.name}: ${cause.message}`, stack: cause.stack, place: event ? `${event.method} ${event.path}` : '' };
    if (!elsewhere) return reportError(checkReport('server', raw));
    // The API answered with an error: it already knows.
    if (cause instanceof FetchError && cause.status) return;
    await fetch(`${elsewhere}/api/errors`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...raw, source: 'pages' }), signal: AbortSignal.timeout(3000),
    }).catch(() => undefined);
  });

  if (elsewhere || import.meta.prerender) return;
  const write = () => oneAtATime('figures', async () => {
    try {
      const pb = await adminPb();
      await writeErrors(pb);
      await writeAudience(pb);
    } catch (error) {
      // Kept in memory for the next time; never reported as an error, which would go round in circles.
      console.error('[figures]', error instanceof Error ? error.message : error);
    }
  });
  const timer = setInterval(write, 30_000);
  timer.unref();
  nitro.hooks.hook('close', async () => {
    clearInterval(timer);
    await write();
  });
});
