import { describe, expect, it } from 'vitest';
import {
  deriveUsername, isOAuthProvider, isValidUsername, looksLikeEmail, safeRedirect, sanitizeUsername,
} from '#shared/utils/account';

describe('usernames', () => {
  it('accepts the PocketBase pattern only', () => {
    expect(isValidUsername('ada_l.1-x')).toBe(true);
    expect(isValidUsername('ab')).toBe(false);
    expect(isValidUsername('a'.repeat(31))).toBe(false);
    expect(isValidUsername('with space')).toBe(false);
    expect(isValidUsername('éèé')).toBe(false);
  });

  it('sanitizes provider names', () => {
    expect(sanitizeUsername('Éloïse Martin')).toBe('Eloise_Martin');
    expect(sanitizeUsername('..x..')).toBe('x');
    expect(sanitizeUsername('!!!')).toBe('');
  });

  it('derives a username from the e-mail local part', async () => {
    expect(await deriveUsername('ada.lovelace@example.com', () => false)).toBe('ada.lovelace');
  });

  it('adds a suffix when taken and pads short names', async () => {
    const taken = new Set(['ada', 'ada2']);
    expect(await deriveUsername('ada@example.com', (c) => taken.has(c))).toBe('ada3');
    expect(await deriveUsername('a@example.com', () => false)).toBe('auser');
    expect(await deriveUsername('+++@example.com', () => false)).toBe('user');
  });

  it('keeps the result within 30 characters', async () => {
    const long = 'x'.repeat(40);
    const taken = new Set(['x'.repeat(30)]);
    const result = await deriveUsername(`${long}@example.com`, (c) => taken.has(c));
    expect(result.length).toBeLessThanOrEqual(30);
    expect(isValidUsername(result)).toBe(true);
    expect(result).not.toBe('x'.repeat(30));
  });
});

describe('safeRedirect', () => {
  it('keeps local paths', () => {
    expect(safeRedirect('/catalog?q=led')).toBe('/catalog?q=led');
    expect(safeRedirect('/fr/settings#email')).toBe('/fr/settings#email');
  });

  it('refuses anything that leaves the site', () => {
    for (const bad of ['//evil.test', '/\\evil.test', 'https://evil.test', 'javascript:alert(1)', 'evil', '', '/a\nb', '/api/auth/me']) {
      expect(safeRedirect(bad)).toBe('/');
    }
    expect(safeRedirect(undefined, '/home')).toBe('/home');
    expect(safeRedirect(['/x'])).toBe('/');
  });
});

describe('small checks', () => {
  it('knows the providers', () => {
    expect(isOAuthProvider('google')).toBe(true);
    expect(isOAuthProvider('microsoft')).toBe(false);
  });
  it('checks e-mail shape', () => {
    expect(looksLikeEmail('a@b.co')).toBe(true);
    expect(looksLikeEmail('a@b')).toBe(false);
    expect(looksLikeEmail(3)).toBe(false);
  });
});
