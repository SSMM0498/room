// Settings of the database that follow the deployment, run by release.sh: the
// address of the site, and a backup of the database and its files every night, the
// last 7 being kept. The password stays in the environment, out of the process list.
const { NUXT_POCKETBASE_URL: DB, NUXT_POCKETBASE_ADMIN_EMAIL: identity, NUXT_POCKETBASE_ADMIN_PASSWORD: password, NUXT_APP_URL: appURL } = process.env;

const call = async (method, path, body, token) => {
  const response = await fetch(DB + path, {
    method, headers: { 'content-type': 'application/json', ...(token ? { authorization: token } : {}) }, body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  return await response.json();
};

const { token } = await call('POST', '/api/collections/_superusers/auth-with-password', { identity, password });
await call('PATCH', '/api/settings', { meta: { appName: 'rOOm', appURL }, backups: { cron: '0 3 * * *', cronMaxKeep: 7 } }, token);
