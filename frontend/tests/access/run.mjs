/**
 * Runs the access tests on a throwaway copy of the site: `yarn test:access`.
 *
 * It builds the backend and the frontend apart from the ones in use, starts
 * both on free ports with an empty database, runs tests/access/access.test.ts
 * against them, then stops and deletes everything. The development database is
 * never read nor written.
 */
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, openSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const frontend = fileURLToPath(new URL('../..', import.meta.url));
const backend = resolve(frontend, '../backend');
const work = mkdtempSync(join(tmpdir(), 'room-access-'));
const buildDir = join(frontend, 'node_modules/.cache/room-access');
const running = [];

const freePort = () => new Promise((done) => {
  const server = createServer().listen(0, '127.0.0.1', () => {
    const { port } = server.address();
    server.close(() => done(port));
  });
});

/** Runs a command to its end; its output is shown only when it fails. */
const run = (command, args, options = {}) => new Promise((done, fail) => {
  const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'], ...options });
  let output = '';
  child.stdout.on('data', (data) => { output += data; });
  child.stderr.on('data', (data) => { output += data; });
  child.on('exit', code => (code === 0 ? done() : fail(new Error(`${command} failed\n${output.slice(-4000)}`))));
  child.on('error', fail);
});

function start(name, command, args, options) {
  const log = join(work, `${name}.log`);
  const file = openSync(log, 'w');
  running.push(spawn(command, args, { stdio: ['ignore', file, file], ...options }));
  return log;
}

async function waitFor(url, log) {
  for (let i = 0; i < 100; i++) {
    if (await fetch(url).then(res => res.ok, () => false)) return;
    await new Promise(done => setTimeout(done, 200));
  }
  throw new Error(`${url} does not answer\n${readFileSync(log, 'utf8').slice(-3000)}`);
}

const buildSite = `
  import { buildNuxt, loadNuxt } from '@nuxt/kit';
  const nuxt = await loadNuxt({ cwd: process.cwd(), dev: false, overrides: {
    buildDir: ${JSON.stringify(join(buildDir, 'nuxt'))},
    devtools: { enabled: false },
    nitro: { output: { dir: ${JSON.stringify(join(buildDir, 'output'))} } },
  } });
  await buildNuxt(nuxt);
  await nuxt.close();
  process.exit(0);
`;

let code = 1;
try {
  console.log('Building a copy of the site…');
  mkdirSync(buildDir, { recursive: true });
  const pocketbase = join(work, 'pocketbase');
  await Promise.all([
    run('go', ['build', '-o', pocketbase, '.'], { cwd: backend }),
    run('node', ['--input-type=module', '-e', buildSite], { cwd: frontend, env: { ...process.env, NODE_ENV: 'production' } }),
  ]);

  const [dbPort, sitePort] = [await freePort(), await freePort()];
  const admin = { email: 'root@test.dev', password: randomBytes(24).toString('hex') };
  const data = join(work, 'data');
  await run(pocketbase, ['site-account', '--dir', data], {
    cwd: work, env: { ...process.env, NUXT_POCKETBASE_ADMIN_EMAIL: admin.email, NUXT_POCKETBASE_ADMIN_PASSWORD: admin.password },
  });
  const db = `http://127.0.0.1:${dbPort}`;
  const site = `http://127.0.0.1:${sitePort}`;
  const dbLog = start('db', pocketbase, ['serve', '--dir', data, `--http=127.0.0.1:${dbPort}`], { cwd: work });
  await waitFor(`${db}/api/health`, dbLog);
  const siteLog = start('site', 'node', [join(buildDir, 'output/server/index.mjs')], {
    cwd: work,
    env: {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      TMPDIR: work,
      NODE_ENV: 'production',
      NITRO_HOST: '127.0.0.1',
      NITRO_PORT: String(sitePort),
      NUXT_POCKETBASE_URL: db,
      NUXT_POCKETBASE_ADMIN_EMAIL: admin.email,
      NUXT_POCKETBASE_ADMIN_PASSWORD: admin.password,
      // The prepared answers: no model is called.
      NUXT_TUTOR_DEMO: '1',
      // Nothing listens there: the tests only look at who may call the route.
      NUXT_ARDUINO_COMPILER_URL: 'http://127.0.0.1:9',
    },
  });
  await waitFor(`${site}/api/themes`, siteLog);

  code = spawnSync(join(frontend, 'node_modules/.bin/vitest'), ['run', 'tests/access', ...process.argv.slice(2)], {
    cwd: frontend,
    stdio: 'inherit',
    env: { ...process.env, ACCESS_SITE: site, ACCESS_DB: db, ACCESS_EMAIL: admin.email, ACCESS_PASSWORD: admin.password },
  }).status ?? 1;
  const errors = readFileSync(siteLog, 'utf8').split('\n').filter(line => /ReferenceError|TypeError/.test(line) && !line.includes('fetch failed'));
  if (errors.length > 0) console.log(`The site logged:\n${[...new Set(errors)].slice(0, 10).join('\n')}`);
} catch (error) {
  console.error(error.message ?? error);
} finally {
  await Promise.all(running.map(child => new Promise((done) => {
    if (child.exitCode !== null) return done();
    child.on('exit', done);
    child.kill();
  })));
  rmSync(work, { recursive: true, force: true });
}
process.exit(code);
