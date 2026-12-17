import { ARDUINO_MAX_CODE_BYTES } from '~~/shared/utils/arduino';

/**
 * Compiles an Arduino sketch for the workshop.
 *
 * Answers `{ ok: true, hex, flash, ram, warnings, cached }` or
 * `{ ok: false, errors }`. Refusals that are not about the sketch itself use
 * HTTP statuses: 429 over the quota, 413 over 100 KB, 503 when the compilation
 * service cannot be reached.
 */
export default defineEventHandler(async (event) => {
  const body = await readBody<{ board?: string; code?: string }>(event);
  const board = body?.board ?? 'uno';
  const code = typeof body?.code === 'string' ? body.code : '';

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

  if (Buffer.byteLength(code, 'utf8') > ARDUINO_MAX_CODE_BYTES) {
    throw createError({ statusCode: 413, statusMessage: 'The sketch is larger than 100 KB' });
  }

  try {
    const key = compileCacheKey(board, await compilerToolchain(), code);
    const cached = await readCompileCache(key);
    if (cached) return { ...cached, cached: true };

    const result = await callCompilerService(board, code);
    await writeCompileCache(key, result);
    return { ...result, cached: false };
  } catch (error) {
    console.error('[arduino] compilation service unreachable:', error);
    throw createError({ statusCode: 503, statusMessage: 'Compilation service unavailable' });
  }
});
