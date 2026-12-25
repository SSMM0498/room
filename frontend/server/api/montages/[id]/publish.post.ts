import type PocketBase from 'pocketbase';
import type { RecordModel } from 'pocketbase';
import { ARDUINO_COMPILE_QUOTA, ARDUINO_MAX_CODE_BYTES } from '~~/shared/utils/arduino';

/**
 * Publishes a montage to the Community. A circuit must contain something
 * besides the board and its program must compile; a 3D model must have
 * something to print. The pre-sort then publishes it, holds it for review, or
 * sends it back.
 */
export default defineEventHandler(async (event) => {
  const user = await requireVerified(event);
  const pb = await adminPb();
  const id = getRouterParam(event, 'id')!;
  await loadOwnedMontage(pb, id, user);
  const body = await readBody<{ visibility?: string; description?: string; themes?: string[] }>(event) ?? {};
  const visibility = body.visibility === 'unlisted' ? 'unlisted' : body.visibility === 'public' ? 'public' : null;
  if (!visibility) throw createError({ statusCode: 400, statusMessage: 'Visibility must be public or unlisted' });
  return await oneAtATime(`montages:${id}`, () => publish(pb, user, id, body, visibility));
});

async function publish(pb: PocketBase, user: RecordModel, id: string, body: { description?: string; themes?: string[] }, visibility: 'public' | 'unlisted') {
  const montage = await loadOwnedMontage(pb, id, user);
  if (montage.status === 'removed') throw createError({ statusCode: 403, statusMessage: 'This content was removed' });
  // An already published montage was counted when it was first published.
  if (!montage.published_at) await assertPublicationQuota(pb, user.id);

  const circuit = montage.circuit as { code?: { text?: string } };
  const design = workshopOf(montage) === 'design';
  if ((design ? designLines(circuit) : partLines(circuit)).length === 0) {
    throw createError({ statusCode: 422, statusMessage: design ? 'The model has nothing to print' : 'The montage has no part besides the board', data: { code: 'no-parts' } });
  }
  if (!design) await assertCompiles(user, circuit?.code?.text ?? '');

  const description = typeof body.description === 'string' ? body.description.slice(0, 5000) : montage.description ?? '';
  const themes = body.themes !== undefined ? await checkedThemes(pb, body.themes) : montage.themes ?? [];
  const result = await runPreSort(montageInput({ ...montage, description }, user.created));

  const data: Record<string, unknown> = { description, themes };
  if (result.verdict === 'publish') {
    Object.assign(data, { status: visibility, published_at: montage.published_at || new Date().toISOString(), moderation_note: '' });
  } else if (result.verdict === 'review') {
    Object.assign(data, { status: 'review', moderation_note: result.reasons.join(', ') });
  } else {
    Object.assign(data, { status: 'draft', moderation_note: result.reasons.join(', ') });
  }
  await pb.collection('montages').update(montage.id, data);
  if (data.status === 'public' && !montage.published_at) await announcePublication(pb, 'montages', montage);
  if (data.status === 'review') await notifyAdmins(pb, { type: 'review', actor: user.id, title: montage.title, link: '/admin?tab=queue' });
  return result;
}

/** The program of a circuit must compile. Same path as /api/arduino/compile: the cache first, then the service. */
async function assertCompiles(user: RecordModel, code: string) {
  if (Buffer.byteLength(code, 'utf8') > ARDUINO_MAX_CODE_BYTES) throw createError({ statusCode: 413, statusMessage: 'The sketch is larger than 100 KB' });
  let compiled;
  try {
    const key = compileCacheKey('uno', await compilerToolchain(), code);
    compiled = await readCompileCache(key);
    if (!compiled) {
      const quota = consumeCompileQuota(`user:${user.id}`, ARDUINO_COMPILE_QUOTA.account);
      if (!quota.allowed) {
        throw createError({ statusCode: 429, statusMessage: 'Too many compilations', data: { retryAfterSeconds: quota.retryAfterSeconds } });
      }
      compiled = await callCompilerService('uno', code);
      await writeCompileCache(key, compiled);
    }
  } catch (error) {
    if (isError(error)) throw error;
    console.error('[montage] compilation service unreachable:', error);
    throw createError({ statusCode: 503, statusMessage: 'Compilation service unavailable' });
  }
  if (!compiled.ok) {
    throw createError({
      statusCode: 422,
      statusMessage: 'The program does not compile',
      data: { code: 'compile-errors', errors: compiled.errors },
    });
  }
}
