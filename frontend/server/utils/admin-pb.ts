import PocketBase from 'pocketbase';
import { useRuntimeConfig } from '#imports';

/**
 * A PocketBase client signed in as a superuser.
 *
 * Every collection is closed to ordinary clients (backend/migrations): the
 * server reads and writes through this client, after checking the rules of the
 * school itself (server/utils/school.ts). Never hand its records to the browser
 * as they are: map them first.
 */
let client: PocketBase | null = null;
let signingIn: Promise<PocketBase> | null = null;

export async function adminPb(): Promise<PocketBase> {
  if (client && client.authStore.isValid) return client;
  if (signingIn) return signingIn;

  signingIn = (async () => {
    const config = useRuntimeConfig();
    if (!config.POCKETBASE_URL || !config.POCKETBASE_ADMIN_EMAIL || !config.POCKETBASE_ADMIN_PASSWORD) {
      throw createError({ statusCode: 500, statusMessage: 'PocketBase superuser is not configured.' });
    }
    const pb = new PocketBase(config.POCKETBASE_URL);
    pb.autoCancellation(false);
    await pb.collection('_superusers').authWithPassword(config.POCKETBASE_ADMIN_EMAIL, config.POCKETBASE_ADMIN_PASSWORD);
    client = pb;
    return pb;
  })();

  try {
    return await signingIn;
  } finally {
    signingIn = null;
  }
}
