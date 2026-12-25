// Switches on the sign-in with Google or GitHub, run by `make oauth` on the
// server. The client secret is typed here, hidden, and goes to PocketBase only.
//   node oauth.mjs <google|github> <client id>
import { createInterface } from 'node:readline';

const [name, clientId] = process.argv.slice(2);
const DB = process.env.NUXT_POCKETBASE_URL;

const ask = question => new Promise((done) => {
  const input = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  input.question(question, (answer) => { input.close(); console.log(); done(answer.trim()); });
  input._writeToOutput = () => {};
});

const call = async (method, path, token, body) => {
  const response = await fetch(DB + path, {
    method, headers: { 'content-type': 'application/json', ...(token ? { authorization: token } : {}) }, body: body && JSON.stringify(body),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`${path}: ${response.status} ${text}`);
  return JSON.parse(text);
};

try {
  if (!['google', 'github'].includes(name) || !clientId) throw new Error('usage: oauth.mjs <google|github> <client id>');
  const clientSecret = await ask(`Client secret of ${name} (hidden): `);
  if (clientSecret.length < 20 || /\s/.test(clientSecret)) throw new Error('This does not look like a client secret. Nothing was changed.');
  const { token } = await call('POST', '/api/collections/_superusers/auth-with-password', null, {
    identity: process.env.NUXT_POCKETBASE_ADMIN_EMAIL, password: process.env.NUXT_POCKETBASE_ADMIN_PASSWORD,
  });
  // PocketBase does not give the saved secrets back. It keeps those left out as
  // long as the providers stay in the same order: replace in place, or add last.
  const { oauth2 } = await call('GET', '/api/collections/users', token);
  const provider = { name, clientId, clientSecret };
  const known = oauth2.providers.some(saved => saved.name === name);
  const providers = known ? oauth2.providers.map(saved => (saved.name === name ? provider : saved)) : [...oauth2.providers, provider];
  await call('PATCH', '/api/collections/users', token, { oauth2: { ...oauth2, enabled: true, providers } });
  const methods = await call('GET', '/api/collections/users/auth-methods');
  console.log(`Saved. Sign-in switched on with: ${methods.oauth2.providers.map(provider => provider.name).join(', ')}`);
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
