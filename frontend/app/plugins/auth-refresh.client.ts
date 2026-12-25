/**
 * The persisted account can be out of date (verified, role, suspension) and an
 * OAuth sign-in sets the cookie without the page knowing: ask the server once
 * the app is up.
 */
export default defineNuxtPlugin((nuxtApp) => {
  nuxtApp.hook('app:mounted', () => {
    void useAuth().checkAuth();
  });
});
