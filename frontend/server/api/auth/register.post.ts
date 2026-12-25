import { isValidUsername, looksLikeEmail, PASSWORD_MIN_LENGTH } from '#shared/utils/account';

/**
 * Creates the account, sends the verification e-mail and signs the new user
 * in (the spec asks for an immediate connection, the e-mail is not a gate).
 * The users collection is closed to ordinary clients, so the superuser client
 * creates the record after the checks below.
 */
export default defineEventHandler(async (event) => {
  accountRateLimit(`register:${clientIp(event)}`, 10, 60 * 60 * 1000);

  const body = await readBody(event);
  const email = String(body?.email ?? '').trim();
  const username = String(body?.username ?? '').trim();
  const password = String(body?.password ?? '');
  const language = body?.language === 'fr' ? 'fr' : 'en';

  const fields: Record<string, string> = {};
  if (!looksLikeEmail(email)) fields.email = 'validation_is_email';
  if (!isValidUsername(username)) fields.username = 'validation_invalid_username';
  if (password.length < PASSWORD_MIN_LENGTH) fields.password = 'validation_min_text_constraint';
  if (Object.keys(fields).length) {
    throw createError({ statusCode: 400, statusMessage: 'Validation failed', data: { code: 'validation', fields } });
  }

  const admin = await adminPb();
  try {
    await admin.collection('users').create({
      email,
      username,
      password,
      passwordConfirm: password,
      name: username,
      language,
      // Hidden by default: the public shapes never carry the address anyway.
      emailVisibility: false,
    });
  } catch (error) {
    failFromPb(error, { status: 400, message: 'Registration failed' });
  }

  const pb = await createPocketBaseInstance(event);
  // A failed e-mail must not undo the sign-up: the user can ask for another one.
  try {
    await plainPb().collection('users').requestVerification(email);
  } catch {
    console.warn('Verification e-mail could not be sent at registration.');
  }

  try {
    const auth = await pb.collection('users').authWithPassword(email, password);
    return { user: toSessionUser(auth.record) };
  } catch (error) {
    failFromPb(error, { status: 500, message: 'Account created but sign-in failed' });
  }
});
