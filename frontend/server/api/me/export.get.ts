import type { RecordModel } from 'pocketbase';

/**
 * Everything the school holds about the signed-in account, as one JSON file
 * (spec: export of the data). The password hash and the token key never leave
 * the database; the recordings and audio of the contents are files, listed by
 * name, not embedded.
 */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event);
  const admin = await adminPb();

  const all = (collection: string, field: string) =>
    admin.collection(collection).getFullList({ filter: admin.filter(`${field} = {:id}`, { id: user.id }), batch: 200 })
      .catch(() => [] as RecordModel[]);

  const [montages, attempts, progress, reviews, comments, contents, bookmarks, orders, notifications, tutor, paths, lives, following] = await Promise.all([
    all('montages', 'owner'),
    all('attempts', 'owner'),
    all('progress', 'user'),
    all('reviews', 'user'),
    all('comments', 'author'),
    all('courses', 'author'),
    all('bookmarks', 'user'),
    all('orders', 'user'),
    all('notifications', 'user'),
    all('tutor_exchanges', 'user'),
    all('paths', 'author'),
    all('lives', 'author'),
    all('followers', 'user'),
  ]);

  const clean = (record: RecordModel) => {
    const { collectionId, collectionName, expand, ...rest } = record as RecordModel & Record<string, unknown>;
    void collectionId; void collectionName; void expand;
    return rest;
  };

  const withoutNote = (record: RecordModel) => {
    const { moderation_note, ...rest } = clean(record) as Record<string, unknown>;
    void moderation_note;
    return rest;
  };

  const { password, tokenKey, ...profile } = clean(user) as Record<string, unknown>;
  void password; void tokenKey;

  const payload = {
    exportedAt: new Date().toISOString(),
    profile,
    montages: montages.map(clean),
    attempts: attempts.map(clean),
    progress: progress.map(clean),
    reviews: reviews.map(clean),
    comments: comments.map(clean),
    bookmarks: bookmarks.map(clean),
    orders: orders.map(clean),
    notifications: notifications.map(clean),
    // The questions asked to the tutor in the last 30 days, and its answers.
    tutor: tutor.map(clean),
    // Metadata of the tutorials and courses written by the account.
    tutorials: contents.map(withoutNote),
    paths: paths.map(withoutNote),
    lives: lives.map(clean),
    following: following.map(clean),
  };

  setHeader(event, 'Content-Type', 'application/json; charset=utf-8');
  setHeader(event, 'Content-Disposition', `attachment; filename="room-export-${user.username}.json"`);
  setHeader(event, 'Cache-Control', 'no-store');
  return JSON.stringify(payload, null, 2);
});
