import { BIO_MAX_LENGTH, isValidUsername, NAME_MAX_LENGTH } from '#shared/utils/account';

/**
 * Updates name, username, bio, language and face (the avatar); every field is
 * optional. The users collection only accepts writes from the superuser, so the
 * checks are done here.
 */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event);
  const body = (await readBody<Record<string, unknown> | null>(event)) ?? {};
  const text = (key: string) => (typeof body[key] === 'string' ? body[key] : null);
  const [name, username, bio, language] = [text('name')?.trim(), text('username')?.trim(), text('bio'), text('language')];

  const errors: Record<string, string> = {};
  const update: Record<string, unknown> = {};

  if (name != null) {
    if (name.length > NAME_MAX_LENGTH) errors.name = 'validation_max_text_constraint';
    else update.name = name;
  }
  if (username != null) {
    if (!isValidUsername(username)) errors.username = 'validation_invalid_username';
    else if (username !== user.username) update.username = username;
  }
  if (bio != null) {
    if (bio.length > BIO_MAX_LENGTH) errors.bio = 'validation_max_text_constraint';
    else update.bio = bio;
  }
  if (language != null) {
    if (language === 'en' || language === 'fr') update.language = language;
    else errors.language = 'invalid';
  }
  if (body.face !== undefined) {
    const face = toFace(body.face);
    if (face) update.face = face;
    else errors.face = 'invalid';
  }

  if (Object.keys(errors).length) {
    throw createError({ statusCode: 400, statusMessage: 'Validation failed', data: { code: 'validation', fields: errors } });
  }

  try {
    const admin = await adminPb();
    const saved = Object.keys(update).length ? await admin.collection('users').update(user.id, update) : user;
    return { user: toSessionUser(saved) };
  } catch (error) {
    failFromPb(error, { status: 400, message: 'The profile could not be saved' });
  }
});
