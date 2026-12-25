import { BIO_MAX_LENGTH, isValidUsername, NAME_MAX_LENGTH } from '#shared/utils/account';

const AVATAR_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const AVATAR_MAX_BYTES = 5 * 1024 * 1024;

/**
 * Updates name, username, bio, language and avatar. Takes multipart form data
 * (the avatar is a file); every field is optional. The users collection only
 * accepts writes from the superuser, so the checks are done here.
 */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event);

  const fields: Record<string, string> = {};
  let avatar: { data: Buffer; type: string; filename: string } | null = null;
  const parts = (await readMultipartFormData(event)) ?? [];
  for (const part of parts) {
    if (!part.name) continue;
    if (part.name === 'avatar' && part.filename) {
      avatar = { data: part.data, type: part.type ?? '', filename: part.filename };
    } else {
      fields[part.name] = part.data.toString('utf8');
    }
  }

  const errors: Record<string, string> = {};
  const update: Record<string, unknown> = {};

  if ('name' in fields) {
    const name = fields.name!.trim();
    if (name.length > NAME_MAX_LENGTH) errors.name = 'validation_max_text_constraint';
    else update.name = name;
  }
  if ('username' in fields) {
    const username = fields.username!.trim();
    if (!isValidUsername(username)) errors.username = 'validation_invalid_username';
    else if (username !== user.username) update.username = username;
  }
  if ('bio' in fields) {
    if (fields.bio!.length > BIO_MAX_LENGTH) errors.bio = 'validation_max_text_constraint';
    else update.bio = fields.bio;
  }
  if ('language' in fields) {
    if (fields.language === 'en' || fields.language === 'fr') update.language = fields.language;
    else errors.language = 'invalid';
  }
  if (avatar) {
    if (!AVATAR_TYPES.includes(avatar.type)) errors.avatar = 'validation_invalid_mime_type';
    else if (avatar.data.length > AVATAR_MAX_BYTES) errors.avatar = 'validation_file_size_limit';
    else update.avatar = new File([new Uint8Array(avatar.data)], avatar.filename, { type: avatar.type });
  } else if (fields.removeAvatar === 'true') {
    update.avatar = null;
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
