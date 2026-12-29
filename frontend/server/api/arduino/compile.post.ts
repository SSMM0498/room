import { ARDUINO_MAX_CODE_BYTES } from '~~/shared/utils/arduino';

/**
 * Compiles an Arduino sketch for the workshop.
 *
 * Answers `{ ok: true, hex, flash, ram, warnings, cached }` or
 * `{ ok: false, errors }`. With `debug`, the program can be run line by line and
 * `debug` says where its lines and variables are. Refusals that are not about the sketch itself use
 * HTTP statuses: 429 over the quota, 413 over 100 KB, 503 when the compilation
 * service cannot be reached.
 */
export default defineEventHandler(async (event) => {
  const identity = await compileQuotaIdentity(event);
  const quota = consumeCompileQuota(identity.key, identity.limit);
  if (!quota.allowed) {
    setResponseHeader(event, 'Retry-After', quota.retryAfterSeconds);
    throw createError({
      statusCode: 429,
      statusMessage: 'Too many compilations',
      data: { retryAfterSeconds: quota.retryAfterSeconds, limit: identity.limit },
    });
  }

  const body = await readBody<{ board?: string; code?: string; debug?: boolean }>(event);
  const board = body?.board ?? 'uno';
  const code = typeof body?.code === 'string' ? body.code : '';
  if (Buffer.byteLength(code, 'utf8') > ARDUINO_MAX_CODE_BYTES) {
    throw createError({ statusCode: 413, statusMessage: 'The sketch is larger than 100 KB' });
  }

  try {
    return await compileSketch(board, code, body?.debug === true);
  } catch (error) {
    console.error('[arduino] compilation service unreachable:', error);
    throw createError({ statusCode: 503, statusMessage: 'Compilation service unavailable' });
  }
});
