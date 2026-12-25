import { describe, expect, it } from 'vitest';
import { LoginGuard } from '../../server/utils/login-guard';
import { tokenEnd } from '../../server/utils/revoked';

describe('wrong passwords', () => {
  it('are counted per account, whatever the address', () => {
    const guard = new LoginGuard(3, 1000);
    for (let i = 0; i < 3; i++) {
      expect(guard.wait('ada', `10.0.0.${i}`, 0)).toBe(0);
      guard.attempt('ada', 0);
    }
    expect(guard.wait('ada', '10.0.0.9', 500)).toBe(1);
    expect(guard.wait('bob', '10.0.0.9', 500)).toBe(0);
    expect(guard.wait('ada', '10.0.0.9', 1001)).toBe(0);
  });

  it('made elsewhere do not keep the owner out', () => {
    const guard = new LoginGuard(3, 1000);
    guard.attempt('ada', 0);
    guard.succeeded('ada', 'home');
    for (let i = 0; i < 5; i++) guard.attempt('ada', 0);
    expect(guard.wait('ada', 'home', 1)).toBe(0);
    expect(guard.wait('ada', 'elsewhere', 1)).toBeGreaterThan(0);
  });
});

it('a signed-out session is remembered until its own end', () => {
  const token = `x.${Buffer.from(JSON.stringify({ exp: 5000 })).toString('base64url')}.y`;
  expect(tokenEnd(token)).toBe(5_000_000);
  expect(tokenEnd('nonsense', 0)).toBeGreaterThan(7 * 24 * 3600_000);
});
