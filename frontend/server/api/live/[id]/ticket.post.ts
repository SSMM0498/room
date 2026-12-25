/** A ticket to open the WebSocket of a live from another host; null for a visitor, who needs none. */
export default defineEventHandler(async (event): Promise<{ ticket: string | null }> => {
  const token = tokenOfCookies(getHeader(event, 'cookie') ?? null);
  if (!token || !await accountOfToken(token)) return { ticket: null };
  return { ticket: createLiveTicket(getRouterParam(event, 'id')!, token) };
});
