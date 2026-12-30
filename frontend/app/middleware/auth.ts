export default defineNuxtRouteMiddleware(async (to) => {
  const user = useAuthUser();
  const nuxt = useNuxtApp();

  // Back from Google or GitHub, only the cookie knows the account yet.
  if (!user.value) await useAuth().checkAuth();

  if (!user.value) {
    // Come back to this page after signing in (the login page checks that it is a local path).
    return navigateTo({ path: nuxt.$localePath('/login'), query: { redirect: to.fullPath } }, { replace: true });
  }
});
