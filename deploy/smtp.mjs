// Sets the Gmail account that sends the e-mails, run by `make smtp` on the
// server. The app password is typed here, hidden, and goes to PocketBase only.
//   node smtp.mjs <gmail address>
import { createInterface } from 'node:readline';

const address = process.argv[2];
if (!address?.includes('@')) throw new Error('usage: smtp.mjs <gmail address>');
const DB = process.env.NUXT_POCKETBASE_URL;

const ask = question => new Promise((done) => {
  const input = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  input.question(question, (answer) => { input.close(); console.log(); done(answer); });
  input._writeToOutput = () => {};
});

const call = async (method, path, token, body) => {
  const response = await fetch(DB + path, {
    method, headers: { 'content-type': 'application/json', ...(token ? { authorization: token } : {}) }, body: JSON.stringify(body),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`${path}: ${response.status} ${text}`);
  return text ? JSON.parse(text) : null;
};

try {
  // Google shows it in four groups; the spaces are not part of it.
  const password = (await ask(`Google app password of ${address} (hidden): `)).replace(/\s/g, '');
  if (password.length !== 16) throw new Error('An app password has 16 letters. Nothing was changed.');
  const { token } = await call('POST', '/api/collections/_superusers/auth-with-password', null, {
    identity: process.env.NUXT_POCKETBASE_ADMIN_EMAIL, password: process.env.NUXT_POCKETBASE_ADMIN_PASSWORD,
  });
  await call('PATCH', '/api/settings', token, {
    meta: { senderName: 'rOOm', senderAddress: address },
    smtp: { enabled: true, host: 'smtp.gmail.com', port: 465, tls: true, authMethod: 'PLAIN', username: address, password },
  });
  console.log('Settings saved. Sending a test to the same address…');
  await call('POST', '/api/settings/test/email', token, { email: address, template: 'password-reset' });
  console.log(`Sent: look at the inbox of ${address}. The link of this test does not work, it is only a test.`);
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
