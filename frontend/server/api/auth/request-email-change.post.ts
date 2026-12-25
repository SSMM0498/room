import { looksLikeEmail } from '#shared/utils/account';

/** Asks PocketBase to e-mail a confirmation link to the new address. */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event);
  accountRateLimit(`email-change:${user.id}`, 5, 60 * 60 * 1000);

  const newEmail = String((await readBody(event))?.newEmail ?? '').trim();
  if (!looksLikeEmail(newEmail)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid e-mail', data: { code: 'validation', fields: { newEmail: 'validation_is_email' } } });
  }
  const pb = await createPocketBaseInstance(event);
  try {
    await pb.collection('users').requestEmailChange(newEmail);
  } catch (error) {
    const fields = pbFieldErrors(error);
    if (fields.newEmail) {
      throw createError({ statusCode: 400, statusMessage: 'Validation failed', data: { code: 'validation', fields: { newEmail: fields.newEmail } } });
    }
    failFromPb(error, { status: 400, message: 'The request could not be sent' });
  }
  return { ok: true };
});
