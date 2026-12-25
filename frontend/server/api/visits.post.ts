/** A page was opened. Counted without a cookie nor an account: see server/utils/audience.ts. */
export default defineEventHandler(async (event) => {
  const address = clientIp(event);
  accountRateLimit(`visit:${address}`, 240, 60_000);
  const body = await readBody<{ page?: unknown; from?: unknown } | null>(event);
  const agent = (getRequestHeader(event, 'user-agent') ?? '').slice(0, 300);
  if (!isRobot(agent)) {
    const ours = [getRequestURL(event).hostname, new URL(appUrl(event)).hostname];
    audience().add({ address, agent, page: pageName(body?.page), from: fromName(body?.from, ours) });
  }
  setResponseStatus(event, 204);
  return null;
});
