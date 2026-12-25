// The nightly backup, encrypted, on the Google Drive of the administrator.
//   node drive.mjs connect <server>   on a computer: access to Drive, and the keys
//   node drive.mjs send               on the server, by room-backup.service
// The server only holds the key that encrypts: it cannot open what it sends. The key
// that decrypts is on Drive next to the backups, locked by a passphrase nobody stores.
// The access asked of Google (drive.file) is limited to the files made by this script.
import { spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { createReadStream, mkdtempSync, openAsBlob, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';

const OAUTH = 'https://oauth2.googleapis.com';
const CONSENT = 'https://accounts.google.com/o/oauth2/v2/auth';
const API = 'https://www.googleapis.com';
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const FOLDER = 'rOOm sauvegardes';
const KEEP = 30;

async function ask(url, options = {}) {
  for (let attempt = 1; ; attempt++) {
    const response = await fetch(url, options).catch(error => ({ ok: false, status: 0, text: async () => String(error.cause ?? error) }));
    if (response.ok) return response;
    const text = (await response.text()).slice(0, 400);
    // A lost connection, a busy service: again. A refusal stays one.
    if (attempt === 4 || !(response.status === 0 || response.status === 429 || response.status >= 500)) {
      throw new Error(`${new URL(url).pathname}: ${response.status} ${text}`);
    }
    await new Promise(done => setTimeout(done, attempt * 5000));
  }
}

const token = async fields => (await ask(`${OAUTH}/token`, { method: 'POST', body: new URLSearchParams(fields) })).json();

function drive(access) {
  const headers = { authorization: `Bearer ${access}` };
  const json = { ...headers, 'content-type': 'application/json' };
  return {
    async list(q) {
      const files = [];
      let page = '';
      do {
        const query = new URLSearchParams({ q, fields: 'nextPageToken,files(id,name)', pageSize: '1000', orderBy: 'name', ...(page ? { pageToken: page } : {}) });
        const answer = await (await ask(`${API}/drive/v3/files?${query}`, { headers })).json();
        files.push(...answer.files);
        page = answer.nextPageToken;
      } while (page);
      return files;
    },
    async folder() {
      const [found] = await this.list(`name = '${FOLDER}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`);
      if (found) return found.id;
      const body = JSON.stringify({ name: FOLDER, mimeType: 'application/vnd.google-apps.folder' });
      return (await (await ask(`${API}/drive/v3/files`, { method: 'POST', headers: json, body })).json()).id;
    },
    async upload(name, path, parent) {
      const start = await ask(`${API}/upload/drive/v3/files?uploadType=resumable&fields=id,md5Checksum`, {
        method: 'POST', headers: json, body: JSON.stringify({ name, parents: [parent] }),
      });
      const sent = await (await ask(start.headers.get('location'), { method: 'PUT', body: await openAsBlob(path) })).json();
      const md5 = createHash('md5');
      for await (const chunk of createReadStream(path)) md5.update(chunk);
      if (sent.md5Checksum !== md5.digest('hex')) throw new Error(`${name} did not arrive whole`);
    },
    trash: id => ask(`${API}/drive/v3/files/${id}`, { method: 'PATCH', headers: json, body: JSON.stringify({ trashed: true }) }),
  };
}

/** A keyring for the time of one job. In /tmp: gpg refuses long paths for its sockets. */
function gpgHome() {
  const home = mkdtempSync('/tmp/room-gpg-');
  const gpg = (args, input) => {
    const done = spawnSync('gpg', ['--homedir', home, '--batch', '--yes', '--quiet', ...args], { input, maxBuffer: 1 << 24 });
    if (done.status !== 0) throw new Error(`gpg ${args.find(arg => !arg.startsWith('-'))}: ${done.error ?? done.stderr}`);
    return done.stdout;
  };
  const close = () => {
    spawnSync('gpgconf', ['--homedir', home, '--kill', 'all']);
    rmSync(home, { recursive: true, force: true });
  };
  return { home, gpg, close };
}

async function send() {
  const credentials = process.env.CREDENTIALS_DIRECTORY;
  const { folder, ...account } = JSON.parse(readFileSync(join(credentials, 'drive.json'), 'utf8'));
  const backups = '/var/lib/room-db/pb_data/backups';
  const last = readdirSync(backups).filter(name => name.endsWith('.zip'))
    .map(name => ({ name, time: statSync(join(backups, name)).mtime })).sort((a, b) => b.time - a.time)[0];
  if (!last) throw new Error('No backup to send');

  const { home, gpg, close } = gpgHome();
  try {
    const name = `room-${last.time.toISOString().slice(0, 16).replace(':', 'h')}.zip.gpg`;
    const { access_token } = await token({ ...account, grant_type: 'refresh_token' });
    const files = drive(access_token);
    const there = await files.list(`'${folder}' in parents and name contains 'room-' and trashed = false`);
    if (!there.some(file => file.name === name)) {
      const locked = join(home, 'backup.gpg');
      gpg(['--trust-model', 'always', '--compress-algo', 'none', '--recipient-file', join(credentials, 'key.asc'), '-o', locked, '--encrypt', join(backups, last.name)]);
      await files.upload(name, locked, folder);
      there.push({ name });
    }
    const old = there.filter(file => /^room-.*\.zip\.gpg$/.test(file.name)).sort((a, b) => a.name < b.name ? 1 : -1).slice(KEEP);
    for (const file of old) if (file.id) await files.trash(file.id);
    console.log(`On Drive: ${name}`);
    // main.go warns the administrators when this date gets old.
    if (Date.now() - last.time < 26 * 3600_000) writeFileSync('/var/lib/room-db/backup-sent', name);
    else throw new Error('The last backup of the database is more than a day old');
  } finally {
    close();
  }
}

const README = `Sauvegardes de rOOm, chiffrées. Une par nuit, les ${KEEP} dernières.

Pour en ouvrir une, sur un ordinateur où gpg est installé :
1. Téléchargez cle.gpg et la sauvegarde voulue (room-….zip.gpg) dans un même dossier.
2. gpg --decrypt cle.gpg | gpg --import        (demande votre phrase secrète)
3. gpg --output room.zip --decrypt room-….zip.gpg

room.zip contient le dossier pb_data de la base. Pour la remettre en place :
arrêtez room-site et room-db, remplacez le contenu de /var/lib/room-db/pb_data,
rendez-le à l'utilisateur room-db (chown -R), puis relancez les deux services.

Sans la phrase secrète, personne ne peut ouvrir ces fichiers, vous compris.
`;

/** The consent page of Google, in the browser of this computer. */
async function consent(client_id, client_secret) {
  const state = randomBytes(16).toString('base64url');
  const code_verifier = randomBytes(48).toString('base64url');
  const server = createServer();
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  const redirect_uri = `http://127.0.0.1:${server.address().port}`;
  const address = `${CONSENT}?${new URLSearchParams({
    client_id, redirect_uri, state, scope: SCOPE, response_type: 'code', access_type: 'offline', prompt: 'consent',
    code_challenge: createHash('sha256').update(code_verifier).digest('base64url'), code_challenge_method: 'S256',
  })}`;
  console.log(`\nYour browser opens on Google. If it does not, open this address:\n${address}\n`);
  spawnSync(process.platform === 'darwin' ? 'open' : 'xdg-open', [address], { stdio: 'ignore' });
  const code = await new Promise((done, fail) => {
    const timer = setTimeout(() => fail(new Error('No answer from Google after 10 minutes')), 600_000);
    server.on('request', (request, response) => {
      const query = new URL(request.url, redirect_uri).searchParams;
      if (query.get('state') !== state) return response.writeHead(404).end();
      clearTimeout(timer);
      response.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', connection: 'close' }).end('Vous pouvez fermer cette page et revenir au terminal.');
      if (query.get('code')) done(query.get('code'));
      else fail(new Error(`Google: ${query.get('error')}`));
    });
  }).finally(() => server.close());
  const answer = await token({ client_id, client_secret, code, code_verifier, redirect_uri, grant_type: 'authorization_code' });
  if (!answer.refresh_token || !answer.scope?.split(' ').includes(SCOPE)) throw new Error('Google did not give access to Drive: start again and tick the box');
  return answer;
}

async function connect(server) {
  const { ROOM_GOOGLE_ID: client_id, ROOM_GOOGLE_SECRET: client_secret, ROOM_PASSPHRASE: passphrase } = process.env;
  const ssh = (command, input) => {
    const done = spawnSync('ssh', [server, command], { input });
    if (done.status !== 0) throw new Error(`ssh: ${done.stderr}`);
    return done.stdout.toString();
  };
  const { access_token, refresh_token } = await consent(client_id, client_secret);
  const files = drive(access_token);
  const folder = await files.folder();

  // The keys are made once: another pair would leave the first backups with the first key.
  if (passphrase) {
    const { home, gpg, close } = gpgHome();
    try {
      const file = name => join(home, name);
      gpg(['--pinentry-mode', 'loopback', '--passphrase', '', '--quick-generate-key', 'rOOm backup', 'default', 'default', 'never']);
      const pub = gpg(['--armor', '--export']);
      writeFileSync(file('secret'), gpg(['--pinentry-mode', 'loopback', '--passphrase', '', '--export-secret-keys']), { mode: 0o600 });
      const withPassphrase = ['--pinentry-mode', 'loopback', '--passphrase-fd', '0'];
      gpg([...withPassphrase, '--cipher-algo', 'AES256', '--s2k-digest-algo', 'SHA512', '--s2k-count', '65011712', '-o', file('cle.gpg'), '--symmetric', file('secret')], passphrase);

      // What a restoration will do, tried now in an empty keyring.
      writeFileSync(file('pub'), pub);
      const other = gpgHome();
      try {
        const proof = randomBytes(1000);
        const locked = other.gpg(['--trust-model', 'always', '--recipient-file', file('pub'), '--encrypt'], proof);
        other.gpg(['--import'], other.gpg([...withPassphrase, '--decrypt', file('cle.gpg')], passphrase));
        if (!other.gpg(['--decrypt'], locked).equals(proof)) throw new Error('The key does not open what it locks');
      } finally {
        other.close();
      }
      writeFileSync(file('LISEZ-MOI.txt'), README);
      await files.upload('cle.gpg', file('cle.gpg'), folder);
      await files.upload('LISEZ-MOI.txt', file('LISEZ-MOI.txt'), folder);
      ssh('umask 077 && cat > /etc/room/backup-key.asc', pub);
    } finally {
      close();
    }
  }
  ssh('umask 077 && cat > /etc/room/drive.json', JSON.stringify({ client_id, client_secret, refresh_token, folder }));
  console.log('Connected. Sending the last backup…');
  const sent = spawnSync('ssh', [server, 'systemctl start room-backup; code=$?; journalctl -u room-backup -n 5 --no-pager -o cat; exit $code'], { stdio: 'inherit' });
  process.exitCode = sent.status;
}

const [action, argument] = process.argv.slice(2);
try {
  if (action === 'send') await send();
  else if (action === 'connect' && argument) await connect(argument);
  else throw new Error('drive.mjs send | connect <server>');
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
