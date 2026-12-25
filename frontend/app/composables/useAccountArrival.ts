/**
 * Someone just signed in: the next header shown greets them. Kept in the session of
 * the browser, because signing in through Google or GitHub leaves the site and comes back.
 */
const KEY = 'room-arrival';
const VALID = 120_000;

export const announceArrival = () => {
  try {
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch { /* storage refused: no greeting */ }
};

/** Whether a greeting is due; asking for it uses it up. */
export const takeArrival = (): boolean => {
  if (!import.meta.client) return false;
  try {
    const at = Number(sessionStorage.getItem(KEY));
    sessionStorage.removeItem(KEY);
    return Date.now() - at < VALID;
  } catch {
    return false;
  }
};
