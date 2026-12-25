/**
 * Wrong passwords counted per account, on top of the limit per IP address: someone
 * with many addresses must not try passwords for ever. An address the account has
 * already signed in from is not held back by the mistakes made elsewhere, or anyone
 * could keep a person out of their own account. In memory, as the other limits.
 */
export class LoginGuard {
  private readonly failures = new Map<string, number[]>();
  private readonly known = new Map<string, Set<string>>();

  constructor(private readonly max = 10, private readonly windowMs = 15 * 60_000, private readonly maxKeys = 10_000) {}

  /** Seconds to wait before another try, 0 when it may go on. */
  wait(account: string, ip: string, now = Date.now()): number {
    if (this.known.get(account)?.has(ip)) return 0;
    const recent = this.recent(account, now);
    return recent.length < this.max ? 0 : Math.ceil((recent[recent.length - this.max]! + this.windowMs - now) / 1000);
  }

  /** To call before the password is checked: tries made together all count. `succeeded` takes it back. */
  attempt(account: string, now = Date.now()) {
    const recent = this.recent(account, now);
    recent.push(now);
    this.failures.delete(account);
    this.failures.set(account, recent);
    if (this.failures.size > this.maxKeys) this.failures.delete(this.failures.keys().next().value!);
  }

  succeeded(account: string, ip: string) {
    this.failures.get(account)?.pop();
    const known = this.known.get(account) ?? new Set();
    known.add(ip);
    if (known.size > 20) known.delete(known.values().next().value!);
    this.known.set(account, known);
    if (this.known.size > this.maxKeys) this.known.delete(this.known.keys().next().value!);
  }

  private recent(account: string, now: number): number[] {
    return (this.failures.get(account) ?? []).filter(at => now - at < this.windowMs);
  }
}

export const loginGuard = new LoginGuard();
