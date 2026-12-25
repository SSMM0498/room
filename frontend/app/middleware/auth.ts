export default defineNuxtRouteMiddleware((to) => {
  const user = useAuthUser();
  const nuxt = useNuxtApp();

  if (!user.value) {
    // Come back to this page after signing in (the login page checks that it is a local path).
    return navigateTo({ path: nuxt.$localePath('/login'), query: { redirect: to.fullPath } }, { replace: true });
  }
});
