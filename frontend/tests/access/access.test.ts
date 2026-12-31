import { readdirSync } from 'node:fs';
import { createServer, type AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import WebSocketClient from 'ws';
import PocketBase, { type RecordModel } from 'pocketbase';
import { beforeAll, describe, expect, it } from 'vitest';

// Who may call each route of the server. Started by `yarn test:access`
// (run.mjs), which gives a site and an empty database made for these tests.
//
// Every route of server/api has its line in ROUTES: a new route without one
// makes the first test fail.

const SITE = process.env.ACCESS_SITE ?? '';
const pb = new PocketBase(process.env.ACCESS_DB);
pb.autoCancellation(false);

/**
 * Who a route is for:
 * - `anyone`: visitors too;
 * - `account`: any signed-in account;
 * - `verified`: an account whose e-mail address is verified;
 * - `author`: the person the content belongs to, and administrators;
 * - `owner`: that person only, not even an administrator;
 * - `admin`: administrators.
 */
type Level = 'anyone' | 'account' | 'verified' | 'author' | 'owner' | 'admin';
type Who = 'visitor' | 'suspended' | 'unverified' | 'learner' | 'author' | 'admin';
const EVERYONE: Who[] = ['visitor', 'suspended', 'unverified', 'learner', 'author', 'admin'];
const ALLOWED: Record<Level, Who[]> = {
  anyone: EVERYONE,
  account: ['unverified', 'learner', 'author', 'admin'],
  verified: ['learner', 'author', 'admin'],
  author: ['author', 'admin'],
  owner: ['author'],
  admin: ['admin'],
};

const circuit = { format: 1, board: 'uno', parts: [{ id: 'uno', type: 'arduino-uno', x: 0, y: 0, rot: 0, props: {} }], wires: [], code: { text: '' } };

/** [file of server/api, who may call it, body sent]. `:name` in the address is an id of `ids`, below. */
const ROUTES: Array<[route: string, level: Level, address: string, body?: unknown]> = [
  ['admin/audience.get', 'admin', 'admin/audience'],
  ['admin/audit.get', 'admin', 'admin/audit'],
  ['admin/courses.get', 'admin', 'admin/courses'],
  ['admin/errors/[id].post', 'admin', 'admin/errors/:error', { resolved: true }],
  ['admin/errors/index.get', 'admin', 'admin/errors'],
  ['admin/featured.post', 'admin', 'admin/featured', { collection: 'courses', id: ':public', featured: true }],
  ['admin/metrics.get', 'admin', 'admin/metrics'],
  ['admin/orders/[id].post', 'admin', 'admin/orders/:order', { status: 'confirmed' }],
  ['admin/orders/index.get', 'admin', 'admin/orders'],
  ['admin/paths/index.get', 'admin', 'admin/paths'],
  ['admin/products/[id].patch', 'admin', 'admin/products/:product', { price: 1 }],
  ['admin/products/index.get', 'admin', 'admin/products'],
  ['admin/products/index.post', 'admin', 'admin/products', { name: 'Produit' }],
  ['admin/queue.get', 'admin', 'admin/queue'],
  ['admin/reports/[id].post', 'admin', 'admin/reports/:report', { status: 'dismissed' }],
  ['admin/themes/[id].delete', 'admin', 'admin/themes/:theme'],
  ['admin/themes/[id].patch', 'admin', 'admin/themes/:theme', { name: 'Autre' }],
  ['admin/themes/index.get', 'admin', 'admin/themes'],
  ['admin/themes/index.post', 'admin', 'admin/themes', { name: 'Thème' }],
  ['admin/users/[id]/role.post', 'admin', 'admin/users/:other/role', { role: 'admin' }],
  ['admin/users/[id]/suspend.post', 'admin', 'admin/users/:other/suspend', { suspended: true }],
  ['admin/users/index.get', 'admin', 'admin/users'],
  ['arduino/compile.post', 'anyone', 'arduino/compile', { board: 'uno', code: 'void setup(){} void loop(){}' }],
  ['attempts/[id].delete', 'owner', 'attempts/:attempt'],
  ['auth/change-password.post', 'account', 'auth/change-password', {}],
  ['auth/confirm-email-change.post', 'anyone', 'auth/confirm-email-change', {}],
  ['auth/confirm-password-reset.post', 'anyone', 'auth/confirm-password-reset', {}],
  ['auth/confirm-verification.post', 'anyone', 'auth/confirm-verification', {}],
  ['auth/delete-account.delete', 'account', 'auth/delete-account', {}],
  ['auth/login-code.post', 'anyone', 'auth/login-code', {}],
  ['auth/login.post', 'anyone', 'auth/login', {}],
  ['auth/logout.post', 'anyone', 'auth/logout'],
  ['auth/me.get', 'account', 'auth/me'],
  ['auth/methods.get', 'anyone', 'auth/methods'],
  ['auth/oauth/[provider].get', 'anyone', 'auth/oauth/none'],
  ['auth/oauth/callback.get', 'anyone', 'auth/oauth/callback'],
  ['auth/profile.patch', 'account', 'auth/profile', { bio: 'Bonjour' }],
  ['auth/register.post', 'anyone', 'auth/register', {}],
  ['auth/request-email-change.post', 'account', 'auth/request-email-change', {}],
  ['auth/request-password-reset.post', 'anyone', 'auth/request-password-reset', {}],
  ['auth/request-verification.post', 'account', 'auth/request-verification', {}],
  ['catalog/home.get', 'anyone', 'catalog/home'],
  ['catalog/suggest.get', 'anyone', 'catalog/suggest?q=led'],
  ['catalog/sections.get', 'anyone', 'catalog/sections'],
  ['comments/[id].delete', 'author', 'comments/:comment'],
  ['comments/[id].patch', 'owner', 'comments/:comment', { content: 'Autre' }],
  ['courses/[id].delete', 'author', 'courses/:draft'],
  ['courses/[id].patch', 'author', 'courses/:draft', { description: 'Autre' }],
  ['courses/[id]/attempts/index.get', 'account', 'courses/:public/attempts'],
  ['courses/[id]/attempts/index.post', 'account', 'courses/:public/attempts', { at: 5, montage: circuit }],
  ['courses/[id]/audio.get', 'anyone', 'courses/:public/audio'],
  ['courses/[id]/bookmark.put', 'account', 'courses/:public/bookmark', { saved: true }],
  ['courses/[id]/comments.get', 'anyone', 'courses/:public/comments'],
  ['courses/[id]/comments.post', 'verified', 'courses/:public/comments', { content: 'Bonjour' }],
  ['courses/[id]/edit.get', 'author', 'courses/:draft/edit'],
  ['courses/[id]/player.get', 'anyone', 'courses/:public/player'],
  ['courses/[id]/recording.get', 'anyone', 'courses/:public/recording'],
  ['courses/[id]/review.put', 'account', 'courses/:foreign/review', { useful: true }],
  ['courses/[id]/status.post', 'author', 'courses/:draft/status', { status: 'archived' }],
  ['courses/[id]/submit.post', 'owner', 'courses/:draft/submit', { visibility: 'public' }],
  ['courses/[id]/upload/[uploadId].get', 'author', 'courses/:draft/upload/none'],
  ['courses/[id]/upload/[uploadId].put', 'author', 'courses/:draft/upload/none?offset=0', {}],
  ['courses/[id]/upload/[uploadId]/finish.post', 'author', 'courses/:draft/upload/none/finish', {}],
  ['courses/[id]/upload/start.post', 'author', 'courses/:draft/upload/start', { kind: 'recording', size: 10, name: 'x.json', type: 'application/json' }],
  ['courses/index.get', 'anyone', 'courses'],
  ['courses/index.post', 'verified', 'courses', { kind: 'tutorial', title: 'Tutoriel' }],
  ['courses/slug/[slug].get', 'anyone', 'courses/slug/public'],
  ['errors.post', 'anyone', 'errors', { message: 'Test' }],
  ['files/[collection]/[recordId]/[filename].get', 'anyone', 'files/courses/:public/none.png'],
  ['health.get', 'anyone', 'health'],
  ['live/[id].get', 'anyone', 'live/:live'],
  ['live/[id]/end.post', 'author', 'live/:live/end', {}],
  ['live/[id]/ticket.post', 'anyone', 'live/:live/ticket', {}],
  ['live/index.get', 'anyone', 'live'],
  ['live/index.post', 'verified', 'live', { title: 'Live' }],
  ['me/addable-courses.get', 'account', 'me/addable-courses'],
  ['me/bookmarks.get', 'account', 'me/bookmarks'],
  ['me/contents.get', 'account', 'me/contents'],
  ['me/courses.get', 'account', 'me/courses'],
  ['me/export.get', 'account', 'me/export'],
  ['me/following.get', 'account', 'me/following'],
  ['montages/[id].delete', 'owner', 'montages/:montage'],
  ['montages/[id].get', 'anyone', 'montages/:montage'],
  ['montages/[id].patch', 'owner', 'montages/:hidden', { description: 'Autre' }],
  ['montages/[id]/copy.post', 'account', 'montages/:montage/copy', {}],
  ['montages/[id]/publish.post', 'owner', 'montages/:montage/publish', {}],
  ['montages/[id]/status.post', 'author', 'montages/:montage/status', { status: 'archived' }],
  ['montages/index.get', 'account', 'montages?scope=mine'],
  ['montages/index.post', 'account', 'montages', { title: 'Montage', circuit }],
  ['notifications/index.get', 'account', 'notifications'],
  ['notifications/read.post', 'account', 'notifications/read', {}],
  ['paths/[id].delete', 'author', 'paths/:path'],
  ['paths/[id].get', 'anyone', 'paths/public'],
  ['paths/[id].patch', 'author', 'paths/:path', { title: 'Autre' }],
  ['paths/[id]/edit.get', 'author', 'paths/:path/edit'],
  ['paths/[id]/status.post', 'author', 'paths/:path/status', { status: 'archived' }],
  ['paths/[id]/submit.post', 'owner', 'paths/:path/submit', { visibility: 'public' }],
  ['paths/index.get', 'anyone', 'paths'],
  ['paths/index.post', 'verified', 'paths', { title: 'Parcours' }],
  ['progress/[courseId].get', 'anyone', 'progress/:public'],
  ['progress/[courseId].put', 'account', 'progress/:public', { position: 5 }],
  ['progress/[courseId]/checkpoint.post', 'account', 'progress/:public/checkpoint', { id: 'x', result: 'passed' }],
  ['reports.post', 'account', 'reports', { target_type: 'course', target_id: ':public', reason: 'Test' }],
  ['shop/orders/[id]/cancel.post', 'owner', 'shop/orders/:order/cancel', {}],
  ['shop/orders/index.get', 'account', 'shop/orders'],
  ['shop/orders/index.post', 'verified', 'shop/orders', {}],
  ['shop/products/[slug].get', 'anyone', 'shop/products/produit'],
  ['shop/products/index.get', 'anyone', 'shop/products'],
  ['themes.get', 'anyone', 'themes'],
  ['tutor/[id]/review.put', 'owner', 'tutor/:exchange/review', { useful: true }],
  ['tutor/index.get', 'anyone', 'tutor'],
  ['tutor/index.post', 'verified', 'tutor', { question: 'À quoi sert une résistance ?', thread: 't1', locale: 'fr' }],
  ['users/[username].get', 'anyone', 'users/author'],
  ['users/[username]/follow.delete', 'account', 'users/author/follow'],
  ['users/[username]/follow.post', 'account', 'users/author/follow', {}],
  ['visits.post', 'anyone', 'visits', { page: '/' }],
];

/** Not called as the others: a WebSocket, whose rights are tested in tests/live and below. */
const SOCKETS = ['live/[id]/socket'];

const cookies: Partial<Record<Who, string>> = {};
const users = {} as Record<Exclude<Who, 'visitor'> | 'other', RecordModel>;
const ids: Record<string, string> = {};

const fill = (text: string) => text.replace(/:([a-z]+)/g, (all, name: string) => ids[name] ?? all);

async function call(who: Who, method: string, address: string, body?: unknown) {
  const response = await fetch(`${SITE}/api/${fill(address)}`, {
    method: method.toUpperCase(),
    redirect: 'manual',
    headers: {
      ...(cookies[who] ? { cookie: cookies[who] } : {}),
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
    },
    body: body !== undefined ? fill(JSON.stringify(body)) : undefined,
  });
  return { status: response.status, text: await response.text() };
}
const json = async (who: Who, address: string) => JSON.parse((await call(who, 'get', address)).text);

async function account(name: string, extra: Record<string, unknown> = {}) {
  const password = `password-of-${name}`;
  return await pb.collection('users').create({
    email: `${name}@test.dev`, username: name, name, password, passwordConfirm: password, verified: true, role: 'learner', ...extra,
  });
}

/** The e-mails the site sends arrive here. */
const mails: string[] = [];
async function receiveMails() {
  const server = createServer((socket) => {
    let mail: string | null = null;
    socket.write('220 test\r\n');
    socket.on('error', () => undefined);
    socket.on('data', (data) => {
      if (mail !== null) {
        mail += data;
        if (!mail.endsWith('\r\n.\r\n')) return;
        mails.push(mail);
        mail = null;
        socket.write('250 ok\r\n');
        return;
      }
      const command = data.toString().slice(0, 4).toUpperCase();
      if (command === 'DATA') mail = '';
      socket.write(command === 'DATA' ? '354 go\r\n' : command === 'QUIT' ? '221 bye\r\n' : '250 ok\r\n');
    });
  });
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
  server.unref();
  await pb.settings.update({ meta: { senderName: 'rOOm', senderAddress: 'room@test.dev' }, smtp: { enabled: true, host: '127.0.0.1', port: (server.address() as AddressInfo).port, tls: false } });
}
/** The code of the next e-mail after the `after` first ones. */
async function codeSent(after: number): Promise<string> {
  for (let i = 0; i < 100 && mails.length <= after; i++) await new Promise(done => setTimeout(done, 50));
  return /^(\d{8})\r?$/m.exec(mails[after] ?? '')?.[1] ?? 'none';
}

const cookiesOf = (response: Response) => response.headers.getSetCookie().map(cookie => cookie.split(';')[0]).join('; ');
const post = (address: string, body: object) => fetch(`${SITE}/api/${address}`, {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
});

async function signIn(who: Exclude<Who, 'visitor'>) {
  const sent = mails.length;
  let response = await post('auth/login', { identity: `${who}@test.dev`, password: `password-of-${who}` });
  expect(response.status, `${who} signs in`).toBe(200);
  if (who === 'admin') {
    expect(cookiesOf(response)).not.toContain('__room_session');
    response = await post('auth/login-code', { challenge: (await response.json()).challenge, code: await codeSent(sent) });
    expect(response.status, 'the code is accepted').toBe(200);
  }
  cookies[who] = cookiesOf(response);
}

const TEXT = 'SECRET-OF-THE-COURSE';
/** One second of sound per cluster, a block in each: enough for the server to cut it. */
const voice = () => new File([new Uint8Array([
  0x1A, 0x45, 0xDF, 0xA3, 0x87, 0x42, 0x82, 0x84, 0x77, 0x65, 0x62, 0x6D, 0x18, 0x53, 0x80, 0x67, 0xFF,
  ...Array.from({ length: 20 }, (_, s) => [0x1F, 0x43, 0xB6, 0x75, 0xFF, 0xE7, 0x82, (s * 1000) >> 8, (s * 1000) & 255, 0xA3, 0x88, 0x81, 0, 0, 0x80, 0xAA, s, s, 0xBB]).flat(),
])], 'audio.webm', { type: 'audio/webm' });
const recording = () => new File([JSON.stringify({
  kind: 'room-arduino-course', format: 2, duration: 20_000, locale: 'fr',
  initial: { montage: circuit, ui: {}, compile: null, sim: null },
  events: [{ t: 1000, a: 'ui:tab', p: { tab: 'serial' } }, { t: 15_000, a: 'sim:out', p: { s: TEXT } }],
  snapshots: [], chapters: [{ t: 0, title: 'Un' }, { t: 10_000, title: 'Deux' }], programs: {},
})], 'course.json', { type: 'application/json' });

async function course(slug: string, extra: Record<string, unknown> = {}) {
  return (await pb.collection('courses').create({
    title: slug, slug, author: users.author.id, kind: 'tutorial', access: 'free', status: slug, duration: 20_000,
    chapters: [{ title: 'Un', at: 0 }, { title: 'Deux', at: 10_000 }], recording: recording(), ...extra,
  })).id;
}

/** Everything in the database, to see that a refused call changed nothing. */
async function database(): Promise<Record<string, RecordModel[]>> {
  const names = (await pb.collections.getFullList()).filter(c => !c.system).map(c => c.name);
  return Object.fromEntries(await Promise.all(names.map(async name => [name, await pb.collection(name).getFullList()] as const)));
}

/** A live of the author's. Starting one ends the one before. */
async function startLive() {
  ids.live = JSON.parse((await call('author', 'post', 'live', { title: 'Live' })).text).id;
}

beforeAll(async () => {
  if (!SITE) throw new Error('Run these tests with `yarn test:access`');
  await pb.collection('_superusers').authWithPassword(process.env.ACCESS_EMAIL!, process.env.ACCESS_PASSWORD!);

  await receiveMails();
  users.author = await account('author');
  users.learner = await account('learner');
  users.unverified = await account('unverified', { verified: false });
  users.suspended = await account('suspended');
  users.admin = await account('admin', { role: 'admin' });
  users.other = await account('other');
  for (const who of ['author', 'learner', 'unverified', 'suspended', 'admin'] as const) await signIn(who);
  // Suspended after signing in: the session cookie is still valid.
  await pb.collection('users').update(users.suspended.id, { suspended: true });

  for (const status of ['public', 'unlisted', 'draft', 'review', 'archived', 'removed']) ids[status] = await course(status);
  ids.premium = await course('premium', { status: 'public', kind: 'course', access: 'premium', author: users.admin.id, audio: voice() });
  ids.foreign = await course('foreign', { status: 'public', author: users.other.id });
  ids.other = users.other.id;
  ids.montage = (await pb.collection('montages').create({ title: 'Montage', owner: users.author.id, circuit, status: 'public' })).id;
  ids.attempt = (await pb.collection('attempts').create({ owner: users.author.id, course: ids.public, at: 1, montage: circuit })).id;
  ids.comment = (await pb.collection('comments').create({ author: users.author.id, course: ids.public, content: 'Bonjour' })).id;
  ids.error = (await pb.collection('errors').create({ fingerprint: 'test', source: 'server', message: 'Test', count: 1 })).id;
  ids.report = (await pb.collection('reports').create({ reporter: users.other.id, target_type: 'course', target_id: ids.public, reason: 'Test', status: 'open' })).id;
  ids.theme = (await pb.collection('themes').getList(1, 1)).items[0]!.id;
  ids.path = (await pb.collection('paths').create({ title: 'Public', slug: 'public', status: 'public', kind: 'tutorial', author: users.author.id, courses: [ids.public, ids.draft] })).id;
  ids.hidden = (await pb.collection('montages').create({ title: 'Brouillon', owner: users.author.id, circuit, status: 'draft' })).id;
  await pb.collection('paths').create({ title: 'Brouillon', slug: 'draft', status: 'draft' });
  ids.product = (await pb.collection('products').create({ name: 'Produit', slug: 'produit', category: 'component', price: 100, stock: 3, status: 'public' })).id;
  await pb.collection('products').create({ name: 'Caché', slug: 'cache', category: 'component', price: 100, stock: 3, status: 'draft' });
  ids.exchange = (await pb.collection('tutor_exchanges').create({ user: users.author.id, thread: 't0', question: 'Question privée ?', answer: 'Réponse', level: 1 })).id;
  ids.order = (await pb.collection('orders').create({
    number: 'R-1', user: users.author.id, currency: 'EUR', total: 100, status: 'received',
    lines: [{ product: ids.product, name: 'Produit', price: 100, quantity: 1 }], delivery: { name: 'Adresse privée' },
  })).id;
  await pb.collection('notifications').create({ user: users.author.id, type: 'comment', title: 'Notification privée' });
  await startLive();
});

describe('every route', () => {
  it('has its line in the list', () => {
    const files = readdirSync(fileURLToPath(new URL('../../server/api', import.meta.url)), { recursive: true, encoding: 'utf8' })
      .filter(file => file.endsWith('.ts')).map(file => file.slice(0, -3)).sort();
    expect([...ROUTES.map(([route]) => route), ...SOCKETS].sort()).toEqual(files);
  });

  it('refuses those it is not for, and changes nothing', async () => {
    const before = await database();
    const wrong: string[] = [];
    for (const [route, level, address, body] of ROUTES) {
      for (const who of EVERYONE.filter(one => !ALLOWED[level].includes(one))) {
        const { status } = await call(who, route.split('.').pop()!, address, body);
        const signedIn = who !== 'visitor' && who !== 'suspended';
        // Someone else's content may answer "not found", so as not to reveal it.
        const right = signedIn ? status === 403 || (status === 404 && (level === 'author' || level === 'owner')) : status === 401;
        if (!right) wrong.push(`${route} as ${who}: ${status}`);
      }
    }
    expect(wrong).toEqual([]);
    expect(await database()).toEqual(before);
  });

  it('answers those it is for', async () => {
    const wrong: string[] = [];
    const calls = ROUTES.flatMap(([route, level, address, body]) =>
      ALLOWED[level].map(who => ({ route, method: route.split('.').pop()!, who, address, body })));
    // What deletes comes last, and is tried by one person only: the next one would find nothing.
    const deletes = calls.filter(one => one.method === 'delete' && one.address.includes(':'))
      .filter((one, index, all) => all.findIndex(other => other.route === one.route) === index);
    for (const { route, method, who, address, body } of [
      ...calls.filter(one => !(one.method === 'delete' && one.address.includes(':')) && one.route !== 'auth/logout.post'),
      ...deletes,
    ]) {
      // Files that were not made for these tests: "not found" is the right answer.
      const missing = route.startsWith('files/') || route.includes('audio') || route.includes('[uploadId]') || route.includes('oauth');
      const { status, text } = await call(who, method, address, body);
      if (status === 401 || status === 403 || (status === 404 && !missing) || (status >= 500 && !route.startsWith('arduino/'))) {
        wrong.push(`${route} as ${who}: ${status} ${text.slice(0, 160)}`);
      }
      // What a call changes must not decide the next one.
      if (route.startsWith('live/')) await startLive();
      if (route === 'admin/users/[id]/role.post') await pb.collection('users').update(users.other.id, { role: 'learner' });
      if (route.startsWith('paths/[id]') && method !== 'delete') await pb.collection('paths').update(ids.path!, { status: 'public' });
      if (/(status|submit|publish)\.post$/.test(route)) {
        await pb.collection('courses').update(ids.draft!, { status: 'draft' });
        await pb.collection('montages').update(ids.montage!, { status: 'public' });
      }
    }
    expect(wrong).toEqual([]);
  });
});

describe('contents that are not public', () => {
  const reads = (id: string) => [`courses/${id}/recording`, `courses/${id}/player`, `courses/${id}/comments`];

  it('shows drafts, reviews and archives to their author and administrators only', async () => {
    // The draft was deleted by the test before: the author has another one.
    ids.draft = await course('second-draft', { status: 'draft' });
    for (const status of ['draft', 'review', 'archived']) {
      for (const address of reads(`:${status}`)) {
        for (const who of ['visitor', 'suspended', 'learner'] as const) expect((await call(who, 'get', address)).status, `${address} ${who}`).toBe(404);
        for (const who of ['author', 'admin'] as const) expect((await call(who, 'get', address)).status, `${address} ${who}`).toBe(200);
      }
      expect((await call('learner', 'put', `progress/:${status}`, { position: 1 })).status).toBe(404);
      expect((await call('learner', 'put', `courses/:${status}/bookmark`, { saved: true })).status).toBe(404);
      expect((await call('learner', 'post', `courses/:${status}/comments`, { content: 'x' })).status).toBe(404);
      expect((await call('learner', 'post', `courses/:${status}/attempts`, { at: 1, montage: circuit })).status).toBe(404);
    }
  });

  it('shows a removed course to administrators only', async () => {
    for (const address of reads(':removed')) {
      expect((await call('author', 'get', address)).status).toBe(404);
      expect((await call('admin', 'get', address)).status).toBe(200);
    }
    expect((await call('author', 'post', 'courses/:removed/status', { status: 'public' })).status).toBe(403);
  });

  it('lists neither drafts nor hidden products', async () => {
    for (const address of ['courses', 'catalog/home', 'catalog/sections', 'paths/public', 'users/author', 'shop/products', 'montages?scope=community']) {
      const { status, text } = await call('learner', 'get', address);
      if (address === 'paths/public' && status === 404) continue; // deleted by an administrator above
      expect(status, address).toBe(200);
      for (const id of ['draft', 'review', 'archived', 'removed', 'unlisted', 'hidden']) expect(text.includes(ids[id]!), `${address} shows ${id}`).toBe(false);
      expect(text).not.toContain('cache');
    }
    expect((await call('learner', 'get', 'shop/products/cache')).status).toBe(404);
    expect((await call('learner', 'get', 'paths/draft')).status).toBe(404);
  });

  it('cuts the recording of a premium course after its first chapter', async () => {
    for (const who of ['visitor', 'learner'] as const) {
      expect((await call(who, 'get', 'courses/:premium/recording')).text).not.toContain(TEXT);
      expect((await json(who, 'courses/:premium/player')).previewUntil).toBe(10_000);
    }
    expect((await call('admin', 'get', 'courses/:premium/recording')).text).toContain(TEXT);
    expect((await call('visitor', 'get', 'courses/:public/recording')).text).toContain(TEXT);
  });
});

describe('a course exclusive to a path', () => {
  const LISTS = ['courses', 'courses?sort=popular', 'catalog/home', 'catalog/sections', 'catalog/sections?q=exclusif', 'catalog/suggest?q=exclusif', 'users/author'];
  const listed = async (id: string) => {
    const shown: string[] = [];
    for (const address of LISTS) if ((await call('visitor', 'get', address)).text.includes(id)) shown.push(address);
    return shown;
  };

  it('is shown in its path and nowhere else, until it leaves it', async () => {
    const id = await course('exclusif', { status: 'public' });
    const [path, other] = await Promise.all(['un', 'deux'].map(slug => pb.collection('paths').create({ title: `Parcours ${slug}`, slug, status: 'public', courses: slug === 'un' ? [id] : [] })));
    expect((await listed(id)).length).toBeGreaterThan(3);

    expect((await call('admin', 'patch', `paths/${path!.id}`, { exclusive: [id, ids.foreign] })).status).toBe(200);
    expect(await listed(id)).toEqual([]);
    expect(await listed(ids.foreign!)).not.toEqual([]); // not a course of this path: nothing changes for it
    expect((await call('visitor', 'get', 'paths/un')).text).toContain(id);
    expect((await json('visitor', `courses/${id}/player`))).toMatchObject({ exclusive: true, path: { slug: 'un', title: 'Parcours un' } });

    // Not in another path as long as it is kept for this one.
    expect((await call('admin', 'patch', `paths/${other!.id}`, { courses: [id] })).status).toBe(409);
    // A change that says nothing about it leaves it exclusive.
    expect((await call('admin', 'patch', `paths/${path!.id}`, { title: 'Parcours un' })).status).toBe(200);
    expect(await listed(id)).toEqual([]);

    // The path of a draft is not named to a visitor.
    await pb.collection('paths').update(path!.id, { status: 'draft' });
    expect((await json('visitor', `courses/${id}/player`))).toMatchObject({ exclusive: false, path: null });
    await pb.collection('paths').update(path!.id, { status: 'public' });

    expect((await call('admin', 'patch', `paths/${path!.id}`, { courses: [] })).status).toBe(200);
    expect((await listed(id)).length).toBeGreaterThan(3);

    // In two paths, it cannot be exclusive. Deleting its path gives it back to the catalog.
    for (const one of [path!, other!]) expect((await call('admin', 'patch', `paths/${one.id}`, { courses: [id] })).status).toBe(200);
    expect((await call('admin', 'patch', `paths/${path!.id}`, { exclusive: [id] })).status).toBe(409);
    await call('admin', 'delete', `paths/${other!.id}`);
    expect((await call('admin', 'patch', `paths/${path!.id}`, { exclusive: [id] })).status).toBe(200);
    expect(await listed(id)).toEqual([]);
    await call('admin', 'delete', `paths/${path!.id}`);
    expect((await listed(id)).length).toBeGreaterThan(3);
  });
});

describe('a path followed step by step', () => {
  it('opens each course once the one before is completed, on the server too', async () => {
    const [one, two] = [await course('pas-un', { status: 'public', checkpoints: [{ id: 'cp', title: 'Un', at: 5000 }] }), await course('pas-deux', { status: 'public', audio: voice() })];
    const create = { title: 'Pas à pas', kind: 'course', courses: [one, two], exclusive: [one, two], in_order: true };
    expect((await call('admin', 'post', 'paths', { ...create, author: '@nobody' })).status).toBe(400);
    const { id, slug } = JSON.parse((await call('admin', 'post', 'paths', { ...create, author: '@author' })).text);
    expect((await call('visitor', 'get', `paths/${slug}`)).status).toBe(404); // a draft
    expect((await call('admin', 'post', `paths/${id}/status`, { status: 'public' })).status).toBe(200);
    // An official path is changed by the administrators only, even when it has another author.
    expect((await call('author', 'patch', `paths/${id}`, { title: 'Autre' })).status).toBe(403);
    expect(await json('visitor', `paths/${slug}`)).toMatchObject({ inOrder: true, author: { username: 'author' } });

    const locks = async (who: Who) => (await json(who, `paths/${slug}`)).courses.map((c: { lockedBy: string | null }) => c.lockedBy);
    const closed = async (who: Who) => {
      const statuses = [];
      for (const what of ['player', 'recording', 'audio']) statuses.push((await call(who, 'get', `courses/${two}/${what}`)).status);
      return statuses;
    };
    for (const who of ['visitor', 'learner'] as const) {
      expect(await locks(who)).toEqual([null, 'pas-un']);
      expect(await closed(who)).toEqual([403, 403, 403]);
      expect((await call(who, 'get', `courses/${one}/player`)).status).toBe(200);
    }
    expect((await json('learner', 'courses/slug/pas-deux')).locked).toEqual({ slug: 'pas-un', title: 'pas-un' });
    expect((await json('learner', `courses/${one}/player`)).next).toMatchObject({ id: two, waits: true });
    expect((await call('learner', 'put', `progress/${two}`, { position: 20_000 })).status).toBe(403);
    // Their author and the administrators are not held back.
    for (const who of ['author', 'admin'] as const) {
      expect(await locks(who)).toEqual([null, null]);
      expect(await closed(who)).toEqual([200, 200, 200]);
    }

    // Watched to its end is not completed: its exercise is left.
    expect((await call('learner', 'put', `progress/${one}`, { position: 20_000 })).status).toBe(200);
    expect(await locks('learner')).toEqual([null, 'pas-un']);
    expect((await call('learner', 'post', `progress/${one}/checkpoint`, { id: 'cp', result: 'passed' })).status).toBe(200);
    expect(await locks('learner')).toEqual([null, null]);
    expect(await closed('learner')).toEqual([200, 200, 200]);
    expect(await closed('visitor')).toEqual([403, 403, 403]);

    // Without the option, everything is open.
    expect((await call('admin', 'patch', `paths/${id}`, { in_order: false })).status).toBe(200);
    expect(await closed('visitor')).toEqual([200, 200, 200]);
    await call('admin', 'delete', `paths/${id}`);
  });
});

describe('a path of the Community', () => {
  it('is made, submitted and changed by its author only', async () => {
    const mine = [await course('com-un', { status: 'public' }), await course('com-deux', { status: 'public' })];
    expect((await call('author', 'post', 'paths', { title: 'Officiel', kind: 'course' })).status).toBe(403);
    // What only administrators choose is not taken from anyone else.
    const { id, slug } = JSON.parse((await call('author', 'post', 'paths', { title: 'Mon parcours', description: 'Deux cours à suivre.', courses: mine.slice(0, 1), access: 'premium', featured: true, author: '@learner' })).text);
    expect(await pb.collection('paths').getOne(id)).toMatchObject({ kind: 'tutorial', status: 'draft', access: 'free', featured: false, author: users.author.id });

    for (const who of ['visitor', 'learner'] as const) expect((await call(who, 'get', `paths/${slug}`)).status).toBe(404);
    for (const [method, what] of [['get', '/edit'], ['patch', ''], ['delete', ''], ['post', '/status'], ['post', '/submit']] as const) {
      expect([403, 404], `${method} ${what}`).toContain((await call('learner', method, `paths/${id}${what}`, method === 'get' ? undefined : { title: 'Pris', status: 'public', visibility: 'public' })).status);
    }

    // One course is not a path yet, and the status route is not a way around the pre-sort.
    expect((await call('author', 'post', `paths/${id}/submit`, { visibility: 'public' })).status).toBe(422);
    // The course of someone else can be in it, but not kept for it.
    expect((await call('author', 'patch', `paths/${id}`, { courses: [...mine, ids.foreign], exclusive: [mine[0], ids.foreign] })).status).toBe(200);
    expect(await pb.collection('courses').getOne(ids.foreign!)).toMatchObject({ only_in: '' });
    expect(await pb.collection('courses').getOne(mine[0]!)).toMatchObject({ only_in: id });
    // Nor a draft of someone else.
    const hidden = await course('com-cache', { status: 'draft', author: users.other.id });
    await call('author', 'patch', `paths/${id}`, { courses: [...mine, hidden] });
    expect((await pb.collection('paths').getOne(id)).courses).not.toContain(hidden);
    expect((await call('author', 'post', `paths/${id}/status`, { status: 'public' })).status).toBe(403);
    expect((await pb.collection('paths').getOne(id)).status).toBe('draft');

    const sent = await call('author', 'post', `paths/${id}/submit`, { visibility: 'public' });
    expect([200, 429]).toContain(sent.status);
    await pb.collection('paths').update(id, { status: 'public' });
    expect((await call('visitor', 'get', `paths/${slug}`)).status).toBe(200);
    expect((await call('visitor', 'get', 'paths?shelf=community')).text).toContain(id);
    expect((await call('visitor', 'get', 'paths?shelf=official')).text).not.toContain(id);
    expect((await call('author', 'delete', `paths/${id}`)).status).toBe(200);
    expect(await pb.collection('courses').getOne(mine[0]!)).toMatchObject({ only_in: '' });
  });
});

describe('the voice of a premium course', () => {
  const bytesOf = async (who: Who) => {
    const response = await fetch(`${SITE}/api/courses/${ids.premium}/audio`, { headers: { range: 'bytes=0-', ...(cookies[who] ? { cookie: cookies[who] } : {}) } });
    return Buffer.from(await response.arrayBuffer());
  };

  it('stops at the end of the first chapter', async () => {
    const whole = Buffer.from(await voice().arrayBuffer());
    expect((await bytesOf('admin')).equals(whole)).toBe(true);
    for (const who of ['visitor', 'learner'] as const) {
      const sent = await bytesOf(who);
      expect(sent.length).toBeGreaterThan(100);
      expect(whole.subarray(0, sent.length).equals(sent)).toBe(true);
      expect(sent.includes(Buffer.from([0xAA, 9, 9, 0xBB]))).toBe(true);
      expect(sent.includes(Buffer.from([0xAA, 10, 10, 0xBB]))).toBe(false);
    }
  });

  it('never tells a shared cache to keep the whole course', async () => {
    const response = await fetch(`${SITE}/api/courses/${ids.premium}/recording`, { headers: { cookie: cookies.admin! } });
    expect(response.headers.get('cache-control')).toContain('private');
  });
});

describe('what an account cannot give itself', () => {
  it('ignores the fields only an administrator sets', async () => {
    await call('learner', 'patch', 'auth/profile', { role: 'admin', verified: false, suspended: false, email: 'x@test.dev', bio: 'ok' });
    const me = await pb.collection('users').getOne(users.learner.id);
    expect([me.role, me.verified, me.email, me.bio]).toEqual(['learner', true, 'learner@test.dev', 'ok']);

    await call('author', 'patch', 'courses/:draft', { access: 'premium', featured: true, status: 'public', author: users.other.id, kind: 'course' });
    const mine = await pb.collection('courses').getOne(ids.draft!);
    expect([mine.access, mine.featured, mine.status, mine.author, mine.kind]).toEqual(['free', false, 'draft', users.author.id, 'tutorial']);
  });

  it('refuses an official course, the review queue and one\'s own role', async () => {
    expect((await call('learner', 'post', 'courses', { kind: 'course', title: 'Officiel' })).status).toBe(403);
    expect((await call('author', 'post', 'courses/:draft/status', { status: 'removed' })).status).toBe(403);
    expect((await call('admin', 'post', `admin/users/${users.admin.id}/role`, { role: 'learner' })).status).toBe(403);
  });
});

describe('personal data', () => {
  it('shows each account its own only', async () => {
    for (const address of ['me/export', 'notifications', 'shop/orders', 'me/contents', 'courses/:public/attempts']) {
      const { status, text } = await call('learner', 'get', address);
      expect(status, address).toBe(200);
      for (const secret of [ids.order!, 'Adresse privée', 'Notification privée', 'author@test.dev']) {
        expect(text.includes(secret), `${address} shows ${secret}`).toBe(false);
      }
    }
    expect((await call('author', 'get', 'shop/orders')).text).toContain('Adresse privée');
  });

  it('never gives an e-mail address, a password or a key to others', async () => {
    for (const address of ['users/author', 'courses', 'courses/slug/public', 'courses/:public/comments', 'courses/:public/player', 'montages/:montage', 'catalog/sections']) {
      const { text } = await call('learner', 'get', address);
      expect(text, address).not.toMatch(/@test\.dev|tokenKey|"password/);
    }
    expect((await call('author', 'get', 'me/export')).text).not.toMatch(/tokenKey|"password/);
  });
});

describe('a live', () => {
  /** Opens the WebSocket of the live and returns the first message, or null when there is none. */
  const hello = (who: Who | null, query = '', cookie = who ? cookies[who] : undefined) => new Promise<Record<string, unknown> | null>((done) => {
    // Node's own WebSocket cannot send cookies.
    const socket = new WebSocketClient(`${SITE.replace('http', 'ws')}/api/live/${ids.live}/socket${query}`, { headers: cookie ? { cookie } : {} });
    socket.on('message', (data: Buffer) => {
      done(JSON.parse(data.toString()));
      socket.close();
    });
    socket.on('error', () => done(null));
    setTimeout(() => done(null), 3000).unref();
  });

  it('is led by its author only', async () => {
    await startLive();
    expect(await hello('visitor')).toMatchObject({ m: 'hello', you: null, host: false });
    expect(await hello('suspended')).toMatchObject({ m: 'hello', you: null });
    expect(await hello('learner', '?host=1')).toMatchObject({ you: users.learner.id, host: false });
    expect(await hello('author', '?host=1')).toMatchObject({ you: users.author.id, host: true });
  });

  it('is announced to the followers, until it ends', async () => {
    await call('learner', 'post', 'users/author/follow', {});
    const news = async () => (await json('learner', 'notifications')).items.filter((item: { type: string; link: string }) => item.type === 'live' && item.link.endsWith(`=${ids.live}`)).length;
    try {
      await startLive();
      const stage = { state: { montage: circuit, ui: {} }, programs: {}, rev: 0 };
      const socket = new WebSocketClient(`${SITE.replace('http', 'ws')}/api/live/${ids.live}/socket?host=1`, { headers: { cookie: cookies.author! } });
      socket.once('message', () => socket.send(JSON.stringify({ m: 'open', stage })));
      await expect.poll(news, { timeout: 5000 }).toBe(1);
      expect((await call('author', 'post', `live/${ids.live}/end`, {})).status).toBe(200);
      await expect.poll(news, { timeout: 5000 }).toBe(0);
      socket.close();
    } finally {
      await call('learner', 'delete', 'users/author/follow');
    }
  });

  it('accepts a ticket instead of the cookie, once and for this live only', async () => {
    await startLive();
    const ticketOf = async (who: Who) => JSON.parse((await call(who, 'post', `live/${ids.live}/ticket`, {})).text).ticket as string | null;
    expect(await ticketOf('visitor')).toBeNull();
    expect(await ticketOf('suspended')).toBeNull();
    expect(await hello(null, `?host=1&ticket=${await ticketOf('learner')}`)).toMatchObject({ you: users.learner.id, host: false });
    const ticket = await ticketOf('author');
    expect(await hello(null, `?host=1&ticket=${ticket}`)).toMatchObject({ you: users.author.id, host: true });
    expect(await hello(null, `?host=1&ticket=${ticket}`)).toMatchObject({ you: null, host: false });
    const old = await ticketOf('author');
    await startLive();
    expect(await hello(null, `?host=1&ticket=${old}`)).toMatchObject({ you: null, host: false });
  });

  it('is announced, then started by its author or cancelled', async () => {
    const plan = (who: Who, starts: unknown) => call(who, 'post', 'live', { title: 'Plus tard', workshop: 'design', starts });
    const soon = new Date(Date.now() + 3600_000).toISOString();
    for (const wrong of [new Date(Date.now() - 60_000).toISOString(), new Date(Date.now() + 100 * 86400_000).toISOString(), 'demain', null, 5]) {
      expect((await plan('author', wrong)).status, String(wrong)).toBe(400);
    }
    const { id } = JSON.parse((await plan('author', soon)).text);
    const listed = async (who: Who, query = '') => (await json(who, `live${query}`) as Array<{ id: string }>).find(live => live.id === id);
    expect(await listed('visitor')).toMatchObject({ title: 'Plus tard', starts: soon, started: null, workshop: 'design' });
    expect(await listed('author', '?mine=1')).toBeTruthy();
    expect(await listed('learner', '?mine=1')).toBeUndefined();
    expect((await call('visitor', 'get', 'live?mine=1')).status).toBe(401);
    expect(await json('learner', `live/${id}`)).toMatchObject({ starts: soon, canEnd: false });

    // A signed-in account sees its own and those of the authors it follows.
    expect(await listed('author')).toBeTruthy();
    await call('learner', 'delete', 'users/author/follow');
    expect(await listed('learner')).toBeUndefined();
    await call('learner', 'post', 'users/author/follow', {});
    expect(await listed('learner')).toMatchObject({ starts: soon });
    await call('learner', 'delete', 'users/author/follow');

    // Nobody else starts it nor cancels it.
    expect((await call('learner', 'post', 'live', { title: 'Volé', planned: id })).status).toBe(404);
    expect((await call('learner', 'post', `live/${id}/end`, {})).status).toBe(403);
    // That of a suspended account is not shown.
    await pb.collection('users').update(users.author.id, { suspended: true });
    expect(await listed('visitor')).toBeUndefined();
    await pb.collection('users').update(users.author.id, { suspended: false });

    // Started, it keeps its link, and cannot be started again.
    expect(JSON.parse((await call('author', 'post', 'live', { title: 'Plus tard', workshop: 'design', planned: id })).text).id).toBe(id);
    expect(await json('visitor', `live/${id}`)).toMatchObject({ starts: null, workshop: 'design' });
    expect((await call('author', 'post', 'live', { title: 'Encore', planned: id })).status).toBe(404);

    const other = JSON.parse((await plan('author', soon)).text).id;
    expect((await call('author', 'post', `live/${other}/end`, {})).status).toBe(200);
    expect((await call('visitor', 'get', `live/${other}`)).status).toBe(404);

    const answers = [];
    for (let i = 0; i < 11; i++) answers.push((await plan('author', soon)).status);
    expect(answers).toEqual([...Array(10).fill(201), 429]);
    for (const live of await pb.collection('lives').getFullList({ filter: 'status = "planned"' })) await pb.collection('lives').delete(live.id);
    await startLive();
  });

  it('gives its label to the course its recording is sent to', async () => {
    const target = await course('replay', { status: 'draft', kind: 'course', type: 'single' });
    for (const live of [true, false]) {
      const text = JSON.stringify({ ...JSON.parse(await recording().text()), live });
      const start = await call('author', 'post', `courses/${target}/upload/start`, { file: 'recording', size: text.length, name: 'course.json', type: 'application/json' });
      expect(start.status, start.text).toBeLessThan(300);
      const { uploadId } = JSON.parse(start.text);
      const put = await fetch(`${SITE}/api/courses/${target}/upload/${uploadId}?offset=0`, { method: 'PUT', headers: { cookie: cookies.author!, 'content-type': 'application/octet-stream' }, body: text });
      expect(put.status).toBeLessThan(300);
      const end = await call('author', 'post', `courses/${target}/upload/${uploadId}/finish`, {});
      expect(end.status, end.text).toBeLessThan(300);
      expect((await pb.collection('courses').getOne(target)).type).toBe(live ? 'live' : 'single');
    }
    await pb.collection('courses').delete(target);
  });

  it('does not believe a cookie made by hand', async () => {
    const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
    const token = `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ id: users.author.id, type: 'auth', collectionId: users.author.collectionId, exp: 4102444800 })}.${part({})}`;
    const forged = `__room_session=${encodeURIComponent(`pb_auth=${encodeURIComponent(JSON.stringify({ token, record: { id: users.author.id, collectionId: users.author.collectionId, collectionName: 'users' } }))}`)}`;
    expect(await hello(null, '?host=1', forged)).toMatchObject({ you: null, host: false });
    // The same cookie, on an ordinary route.
    expect((await fetch(`${SITE}/api/me/contents`, { headers: { cookie: forged } })).status).toBe(401);
  });
});

describe('a content that is online', () => {
  const statusOf = async (collection: string, id: string) => (await pb.collection(collection).getOne(id)).status;

  // The accounts of these tests are new: everything they publish goes to an administrator.
  it('goes back to review when its author changes its text, and refuses some words', async () => {
    ids.edited = await course('edited', { status: 'public', description: 'Une description assez longue' });
    expect((await call('author', 'patch', 'courses/:edited', { title: 'casino' })).status).toBe(422);
    expect(await statusOf('courses', ids.edited)).toBe('public');
    expect((await call('author', 'patch', 'courses/:edited', { level: 'beginner' })).status).toBe(200);
    expect(await statusOf('courses', ids.edited)).toBe('public');
    expect((await call('admin', 'patch', 'courses/:edited', { title: 'Un autre titre' })).status).toBe(200);
    expect(await statusOf('courses', ids.edited)).toBe('public');
    expect((await call('author', 'patch', 'courses/:edited', { title: 'Encore un titre' })).status).toBe(200);
    expect(await statusOf('courses', ids.edited)).toBe('review');
  });

  it('cannot be changed offline and put back', async () => {
    ids.back = await course('back', { status: 'public', published_at: '2026-01-01 00:00:00.000Z' });
    expect((await call('author', 'post', 'courses/:back/status', { status: 'draft' })).status).toBe(200);
    await call('author', 'patch', 'courses/:back', { description: 'Voir https://example.com/' });
    expect((await call('author', 'post', 'courses/:back/status', { status: 'public' })).status).toBe(200);
    expect(await statusOf('courses', ids.back)).toBe('review');
  });

  it('is the same for a montage: its program counts, not the place of its parts', async () => {
    ids.shown = (await pb.collection('montages').create({ title: 'Une lampe', owner: users.author.id, circuit, status: 'public' })).id;
    const moved = { ...circuit, parts: [{ ...circuit.parts[0], x: 40 }] };
    expect((await call('author', 'patch', 'montages/:shown', { circuit: moved })).status).toBe(200);
    expect(await statusOf('montages', ids.shown)).toBe('public');
    expect((await call('author', 'patch', 'montages/:shown', { circuit: { ...circuit, code: { text: '// casino' } } })).status).toBe(422);
    expect((await call('author', 'patch', 'montages/:shown', { circuit: { ...circuit, code: { text: 'int a;' } } })).status).toBe(200);
    expect(await statusOf('montages', ids.shown)).toBe('review');
  });
});

describe('a voice replaced after publication', () => {
  const send = async (id: string) => {
    const bytes = new Uint8Array(await voice().arrayBuffer());
    const { uploadId } = JSON.parse((await call('author', 'post', `courses/${id}/upload/start`, { file: 'audio', size: bytes.length, type: 'audio/webm' })).text);
    await fetch(`${SITE}/api/courses/${id}/upload/${uploadId}?offset=0`, { method: 'PUT', headers: { cookie: cookies.author!, 'content-type': 'application/octet-stream' }, body: bytes });
    expect((await call('author', 'post', `courses/${id}/upload/${uploadId}/finish`)).status).toBe(200);
    return await pb.collection('courses').getOne(id);
  };

  it('waits for an administrator, online or not', async () => {
    const online = await course('heard', { status: 'public', published_at: '2026-01-01 00:00:00.000Z' });
    expect(await send(online)).toMatchObject({ status: 'review', voice_unheard: true, moderation_note: 'voice-changed' });
    expect((await call('admin', 'post', `courses/${online}/status`, { status: 'public' })).status).toBe(200);
    expect(await pb.collection('courses').getOne(online)).toMatchObject({ status: 'public', voice_unheard: false });

    const offline = await course('offline', { status: 'draft', published_at: '2026-01-01 00:00:00.000Z' });
    expect(await send(offline)).toMatchObject({ status: 'draft', voice_unheard: true });
    await call('author', 'post', `courses/${offline}/submit`, { visibility: 'public' });
    expect((await pb.collection('courses').getOne(offline)).moderation_note).toContain('voice-changed');

    expect(await send(await course('never', { status: 'draft' }))).toMatchObject({ status: 'draft', voice_unheard: false });
  });
});

describe('the files of a course', () => {
  const start = (id: string, file: string, size: number) => call('author', 'post', `courses/${id}/upload/start`, { file, size });
  const put = (id: string, upload: string, offset: number, bytes: Uint8Array<ArrayBuffer>) => fetch(`${SITE}/api/courses/${id}/upload/${upload}?offset=${offset}`, {
    method: 'PUT', headers: { cookie: cookies.author!, 'content-type': 'application/octet-stream' }, body: bytes,
  });

  it('arrive whole, are measured, and send a course that is online back to review', async () => {
    const id = await course('sent', { status: 'public' });
    const bytes = new Uint8Array(await recording().arrayBuffer());
    const { uploadId } = JSON.parse((await start(id, 'recording', bytes.length)).text);
    // The same piece twice at once: one is written, the other is told where things stand.
    const answers = await Promise.all([put(id, uploadId, 0, bytes), put(id, uploadId, 0, bytes)]);
    expect(answers.map(answer => answer.status).sort()).toEqual([200, 409]);
    expect((await call('author', 'post', `courses/${id}/upload/${uploadId}/finish`)).status).toBe(200);
    const saved = await pb.collection('courses').getOne(id);
    expect([saved.recording_size, saved.duration, saved.status]).toEqual([bytes.length, 20_000, 'review']);
    expect((await call('author', 'get', `courses/${id}/recording`)).text).toContain(TEXT);

    const voice = new Uint8Array(await new Blob([new Uint8Array([0x1A, 0x45, 0xDF, 0xA3, 0x9F, 0x42, 0x86, 0x81, 0x01, 0x42, 0x82, 0x84, 0x77, 0x65, 0x62, 0x6D]), new Uint8Array(500)]).arrayBuffer());
    const second = JSON.parse((await start(id, 'audio', voice.length)).text);
    expect((await put(id, second.uploadId, 0, voice)).status).toBe(200);
    expect((await call('author', 'post', `courses/${id}/upload/${second.uploadId}/finish`)).status).toBe(200);
    expect((await pb.collection('courses').getOne(id)).audio_size).toBe(voice.length);
  });

  it('may not pass the space of the account, uploads under way included', async () => {
    const MB = 1024 * 1024;
    const [one, two] = [await course('big-one', { status: 'draft', audio_size: 700 * MB }), await course('big-two', { status: 'draft' })];
    expect((await start(two, 'recording', 33 * MB)).status).toBe(413);
    expect((await start(two, 'audio', 201 * MB)).status).toBe(413);
    // Sent together: 700 + 200 fit in 1024, 700 + 200 + 200 do not. A file that replaces another does not count twice.
    const three = await course('big-three', { status: 'draft' });
    expect((await Promise.all([start(two, 'audio', 200 * MB), start(three, 'audio', 200 * MB)])).map(answer => answer.status).sort()).toEqual([200, 413]);
    expect((await start(one, 'audio', 200 * MB)).status).toBe(200);
  });
});

describe('a session', () => {
  it('ends for everyone who holds its cookie when it is signed out', async () => {
    await account('leaver');
    const signedIn = await fetch(`${SITE}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ identity: 'leaver', password: 'password-of-leaver' }) });
    const cookie = signedIn.headers.getSetCookie().map(one => one.split(';')[0]).join('; ');
    const me = () => fetch(`${SITE}/api/auth/me`, { headers: { cookie } }).then(answer => answer.status);
    expect(await me()).toBe(200);
    await fetch(`${SITE}/api/auth/logout`, { method: 'POST', headers: { cookie } });
    expect(await me()).toBe(401);
  });

  it('cannot be guessed by trying passwords from many addresses', async () => {
    await account('target');
    const attempt = (ip: number, identity: string, password: string) => fetch(`${SITE}/api/auth/login`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': `10.1.1.${ip}` }, body: JSON.stringify({ identity, password }),
    }).then(answer => answer.status);
    const answers = await Promise.all(Array.from({ length: 12 }, (_, i) => attempt(i, i % 2 ? 'target' : 'target@test.dev', 'wrong')));
    expect(answers.filter(status => status === 400)).toHaveLength(10);
    expect(await attempt(99, 'target', 'password-of-target')).toBe(429);
  });
});

describe('the sign-in of an administrator', () => {
  const login = async (name: string) => {
    const sent = mails.length;
    const response = await post('auth/login', { identity: name, password: `password-of-${name}` });
    return { response, answer: await response.json(), sent };
  };

  it('needs the code sent by e-mail, once, and keeps the password', async () => {
    await account('chief', { role: 'admin', verified: false });
    const { response, answer, sent } = await login('chief');
    expect(answer.user).toBeNull();
    expect(cookiesOf(response)).not.toContain('__room_session');
    const code = await codeSent(sent);
    expect((await post('auth/login-code', { challenge: answer.challenge, code: code === '00000000' ? '1' : '00000000' })).status).toBe(400);
    expect((await post('auth/login-code', { challenge: 'other', code })).status).toBe(400);
    const accepted = await post('auth/login-code', { challenge: answer.challenge, code });
    expect(accepted.status).toBe(200);
    expect((await fetch(`${SITE}/api/admin/users`, { headers: { cookie: cookiesOf(accepted) } })).status).toBe(200);
    expect((await post('auth/login-code', { challenge: answer.challenge, code })).status).toBe(400);
    expect((await login('chief')).response.status).toBe(200);
  });

  it('starts again after five wrong codes', async () => {
    await account('second', { role: 'admin' });
    const { answer, sent } = await login('second');
    const code = await codeSent(sent);
    for (let i = 0; i < 5; i++) expect((await post('auth/login-code', { challenge: answer.challenge, code: 'x' })).status).not.toBe(200);
    const late = await post('auth/login-code', { challenge: answer.challenge, code });
    expect([late.status, (await late.json()).data.code]).toEqual([400, 'code_expired']);
  });

  it('is asked of someone who becomes one', async () => {
    const user = await account('promoted');
    const { response, answer } = await login('promoted');
    expect(answer.user.role).toBe('learner');
    const me = () => fetch(`${SITE}/api/auth/me`, { headers: { cookie: cookiesOf(response) } }).then(one => one.status);
    expect(await me()).toBe(200);
    expect((await call('admin', 'post', `admin/users/${user.id}/role`, { role: 'admin' })).status).toBe(200);
    expect(await me()).toBe(401);
    expect((await login('promoted')).answer.user).toBeNull();
  });
});

describe('the end of an account', () => {
  const cookieOf = async (name: string) => (await fetch(`${SITE}/api/auth/login`, {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': '10.2.2.2' }, body: JSON.stringify({ identity: name, password: `password-of-${name}` }),
  })).headers.getSetCookie().map(one => one.split(';')[0]).join('; ');
  const remove = (cookie: string, body: object) => fetch(`${SITE}/api/auth/delete-account`, { method: 'DELETE', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify(body) });

  it('asks an account linked to a provider to go through it again', async () => {
    const user = await account('linked');
    await pb.collection('_externalAuths').create({ collectionRef: user.collectionId, recordRef: user.id, provider: 'google', providerId: '1' });
    const cookie = await cookieOf('linked');
    const refused = await remove(cookie, { username: 'linked', password: '' });
    expect([refused.status, (await refused.json()).data.code]).toEqual([403, 'reauth_required']);
    expect((await remove(`${cookie}; __room_fresh=${Buffer.from(JSON.stringify({ fresh: user.id, exp: 9e15 })).toString('base64url')}.x`, { username: 'linked', password: '' })).status).toBe(403);
    expect((await remove(cookie, { username: 'linked', password: 'password-of-linked' })).status).toBe(200);
  });

  it('keeps its orders, and puts back the stock of those that wait', async () => {
    const user = await account('buyer');
    const product = await pb.collection('products').create({ name: 'Moteur', slug: 'moteur', category: 'component', price: 100, stock: 100, status: 'public' });
    const cookie = await cookieOf('buyer');
    const order = (count: number) => fetch(`${SITE}/api/shop/orders`, {
      method: 'POST', headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ lines: [{ slug: 'moteur', count }], total: count * 100, delivery: { name: 'B', address: 'Rue', city: 'Ville', country: 'Pays' } }),
    });
    const stock = async () => (await pb.collection('products').getOne(product.id)).stock;
    expect((await order(40)).status).toBe(200);
    // An account cannot hold the whole stock with orders nobody confirmed.
    expect((await order(40)).status).toBe(429);
    expect((await order(5)).status).toBe(200);
    expect((await order(1)).status).toBe(429);
    expect(await stock()).toBe(55);
    const [first] = await pb.collection('orders').getFullList({ filter: `user = "${user.id}"`, sort: 'created' });
    await pb.collection('orders').update(first!.id, { status: 'confirmed' });

    expect((await remove(cookie, { username: 'buyer', password: 'password-of-buyer' })).status).toBe(200);
    expect(await stock()).toBe(60);
    expect(await pb.collection('orders').getOne(first!.id)).toMatchObject({ user: '', status: 'confirmed' });
    expect((await call('admin', 'get', 'admin/orders')).status).toBe(200);
  });
});

describe('the figures of the site', () => {
  it('count visits and gather errors, without who', async () => {
    const send = (route: string, body: object) => fetch(`${SITE}/api/${route}`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'user-agent': 'Mozilla/5.0 Firefox/140.0' }, body: JSON.stringify(body),
    }).then(answer => answer.status);
    expect(await send('visits', { page: '/fr/shop', from: 'https://example.com/a?b=c' })).toBe(204);
    expect(await send('errors', { message: 'Boom of eve@test.dev', place: '/shop?x=1' })).toBe(204);
    expect(await send('errors', { message: 'Boom of adam@test.dev', place: '/shop?x=1' })).toBe(204);
    // Written every 30 seconds.
    await expect.poll(async () => (await pb.collection('errors').getFullList({ filter: 'message ~ "Boom"' })).map(row => [row.message, row.place, row.count]), { timeout: 45_000, interval: 500 })
      .toEqual([['Boom of <email>', '/shop', 2]]);
    await expect.poll(async () => (await pb.collection('visits').getFullList({ sort: 'kind' })).map(row => [row.kind, row.name, row.views, row.visitors]), { timeout: 10_000, interval: 300 })
      .toEqual([['from', 'example.com', 1, 1], ['page', '/shop', 1, 1], ['site', '', 1, 1]]);
  });
});

describe('the pages', () => {
  it('cannot be shown inside another site', async () => {
    const { headers } = await fetch(`${SITE}/catalog`);
    expect(headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
    expect(headers.get('x-content-type-options')).toBe('nosniff');
  });
});

describe('what is too large', () => {
  it('is refused before it is read', async () => {
    const body = JSON.stringify({ code: 'x'.repeat(5_000_000) });
    const send = (address: string, init: object) => fetch(`${SITE}/api/${address}`, { method: 'POST', headers: { 'content-type': 'application/json' }, ...init }).then(answer => answer.status, () => 0);
    // The connection may be closed while the rest is being sent.
    expect([413, 0]).toContain(await send('arduino/compile', { body }));
    expect([413, 0]).toContain(await send('auth/login', { body }));
    expect(await send('auth/login', { body: new Blob(['{}']).stream(), duplex: 'half' })).toBe(411);
  });

  it('closes the connection to a live', async () => {
    await startLive();
    const closed = (who: Who, bytes: number, query = '') => new Promise<number>((done) => {
      const socket = new WebSocketClient(`${SITE.replace('http', 'ws')}/api/live/${ids.live}/socket${query}`, { headers: cookies[who] ? { cookie: cookies[who] } : {} });
      socket.once('message', () => socket.send('x'.repeat(bytes)));
      socket.on('close', done);
      socket.on('error', () => undefined);
      setTimeout(() => { done(0); socket.close(); }, 4000).unref();
    });
    // More than an instructor may send: refused while it arrives, without being kept.
    expect(await closed('author', 5_000_000, '?host=1')).not.toBe(0);
    expect(await closed('visitor', 60_000_000)).not.toBe(0);
    expect(await closed('visitor', 5000)).not.toBe(0);
    expect(await closed('learner', 2_000_000)).not.toBe(0);
    expect(await closed('learner', 50)).toBe(0);
  });
});
