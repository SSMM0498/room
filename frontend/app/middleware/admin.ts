// Administration pages: an administrator only. The server checks again on every
// call; this only keeps everyone else from landing on an empty page.
export default defineNuxtRouteMiddleware(() => {
  const user = useAuthUser();
  const nuxt = useNuxtApp();
  if (!user.value) return navigateTo(nuxt.$localePath('/login'), { replace: true });
  if ((user.value as { role?: string }).role !== 'admin') return navigateTo(nuxt.$localePath('/'), { replace: true });
});
