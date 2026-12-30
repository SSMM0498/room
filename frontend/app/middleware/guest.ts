export default defineNuxtRouteMiddleware(() => {
  const user = useAuthUser();
  const nuxt = useNuxtApp();

  // Signed-in users have nothing to do on the sign-in pages.
  if (user.value) {
    return navigateTo(nuxt.$localePath(arrivalPath()), { replace: true });
  }
});
