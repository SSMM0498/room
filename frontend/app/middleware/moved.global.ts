/** Pages that were grouped or renamed: the notifications and the links kept from before still name the old ones. */
const MOVED: Record<string, string> = {
  '/my-courses': '/me/learning',
  '/me/contents': '/me/creations',
  '/me/montages': '/me/creations?type=circuit',
};

export default defineNuxtRouteMiddleware((to) => {
  const [, language = '', path = ''] = /^(\/fr(?=\/))?(.*?)\/*$/.exec(to.path) ?? [];
  const now = MOVED[path] ?? (/^\/montage\/[^/]+$/.test(path) ? path.replace('/montage/', '/circuit/') : null);
  if (now) return navigateTo(`${language}${now}`, { replace: true });
});
