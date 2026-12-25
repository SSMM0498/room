import { randomBytes } from 'node:crypto';

/**
 * The sign-ins of administrators that wait for the code sent by e-mail. The password
 * was right, but no session exists yet. In memory: a restart asks to start again.
 */
const TTL_MS = 10 * 60_000;
const MAX_TRIES = 5;
const MAX_WAITING = 1000;

export interface WaitingLogin { user: string; otpId: string }

export class LoginCodes {
  private readonly waiting = new Map<string, WaitingLogin & { until: number; tries: number }>();

  open(login: WaitingLogin, now = Date.now()): string {
    // One at a time per account: starting again cancels the one before.
    for (const [key, one] of this.waiting) if (one.until <= now || one.user === login.user) this.waiting.delete(key);
    if (this.waiting.size >= MAX_WAITING) this.waiting.delete(this.waiting.keys().next().value!);
    const key = randomBytes(32).toString('base64url');
    this.waiting.set(key, { ...login, until: now + TTL_MS, tries: 0 });
    return key;
  }

  /** The sign-in behind a key, for one more try; null once it is over. Tries made together all count. */
  attempt(key: string, now = Date.now()): WaitingLogin | null {
    const one = this.waiting.get(key);
    if (!one || one.until <= now || one.tries >= MAX_TRIES) {
      this.waiting.delete(key);
      return null;
    }
    one.tries++;
    return { user: one.user, otpId: one.otpId };
  }

  close(key: string) {
    this.waiting.delete(key);
  }
}

export const loginCodes = new LoginCodes();
