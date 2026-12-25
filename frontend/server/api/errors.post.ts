/** An error met by a page, in the browser or while it was rendered: see server/utils/site-errors.ts. */
export default defineEventHandler(async (event) => {
  accountRateLimit(`error:${clientIp(event)}`, 30, 600_000);
  const body = await readBody<{ source?: unknown } | null>(event);
  const pages = body?.source === 'pages';
  reportError(checkReport(pages ? 'pages' : 'browser', body, pages ? '' : (getRequestHeader(event, 'user-agent') ?? '').slice(0, 300)));
  setResponseStatus(event, 204);
  return null;
});
