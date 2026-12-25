/** Refuses a request that is too large before anything reads it: read bodies are kept in memory. */
export default defineEventHandler((event) => {
  const status = refuseBody(event.method, event.path, {
    length: getRequestHeader(event, 'content-length'),
    encoding: getRequestHeader(event, 'transfer-encoding'),
  });
  if (!status) return;
  setResponseHeader(event, 'Connection', 'close');
  throw createError({ statusCode: status, statusMessage: status === 413 ? 'The request is too large' : 'Content-Length is required' });
});
