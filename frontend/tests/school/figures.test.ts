import { describe, expect, it } from 'vitest';
import { AudienceCounter, fromName, isRobot, OTHER, pageName } from '~~/server/utils/audience';
import { browserName, checkReport, fingerprint, withoutPersonal } from '~~/server/utils/site-errors';

describe('audience', () => {
  it('counts pages under a name that says nothing of a person', () => {
    expect(pageName('/fr/catalog/course/blink')).toBe('/catalog/course/blink');
    expect(pageName('/fr')).toBe('/');
    expect(pageName('/profile/alice')).toBe('/profile/…');
    expect(pageName('/montage/abc123')).toBe('/montage/…');
    expect(pageName('/auth/reset?token=secret')).toBe('/auth/…');
    expect(pageName('/arduino?course=abc')).toBe('/arduino?course');
    expect(pageName('/arduino?montage=abc')).toBe('/arduino');
    for (const odd of ['/<script>', 'https://x', null, 12, '/catalog/course/A B', `/${'x'.repeat(2000)}`]) expect(pageName(odd)).toBe(OTHER);
  });

  it('keeps the site a visitor comes from, not the address', () => {
    expect(fromName('https://www.example.com/private?q=me', ['room.test'])).toBe('example.com');
    expect(fromName('https://room.test/catalog', ['room.test'])).toBe('');
    expect(fromName('javascript:alert(1)', [])).toBe('');
  });

  it('counts a visitor once a day, and gives back what could not be written', () => {
    const counter = new AudienceCounter('secret');
    const at = Date.UTC(2026, 11, 25, 12);
    const visit = { address: '1.2.3.4', agent: 'Firefox', page: '/', from: '' };
    counter.add(visit, at);
    counter.add({ ...visit, page: '/shop' }, at);
    counter.add({ ...visit, address: '5.6.7.8' }, at);
    const rows = counter.take();
    expect(rows).toContainEqual({ day: '2026-12-25', kind: 'site', name: '', views: 3, visitors: 2 });
    expect(rows).toContainEqual({ day: '2026-12-25', kind: 'page', name: '/', views: 2, visitors: 2 });
    expect(JSON.stringify(rows)).not.toContain('1.2.3.4');
    expect(counter.take()).toEqual([]);
    counter.giveBack(rows);
    counter.add(visit, at);
    expect(counter.take()).toContainEqual({ day: '2026-12-25', kind: 'site', name: '', views: 4, visitors: 2 });
    counter.add(visit, at + 86_400_000);
    expect(counter.take()).toContainEqual({ day: '2026-12-26', kind: 'site', name: '', views: 1, visitors: 1 });
  });

  it('gathers made-up names once there are too many', () => {
    const counter = new AudienceCounter('secret');
    for (let i = 0; i < 2000; i++) counter.add({ address: 'a', agent: 'b', page: `/shop/${i}`, from: '' });
    const rows = counter.take();
    expect(rows.length).toBeLessThan(600);
    expect(rows.find(row => row.name === OTHER)?.views).toBeGreaterThan(1000);
  });

  it('leaves robots out', () => {
    expect(isRobot('Mozilla/5.0 (compatible; Googlebot/2.1)')).toBe(true);
    expect(isRobot('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Firefox/140.0')).toBe(false);
  });
});

describe('errors of the site', () => {
  it('takes out what names someone', () => {
    expect(withoutPersonal('for bob@test.dev at https://a.b/c?token=1 and /api/x?q=me')).toBe('for <email> at https://a.b/c and /api/x');
    expect(checkReport('browser', { message: 'x', place: '/auth/reset?token=secret' })?.place).toBe('/auth/reset');
  });

  it('gathers the same error, and only that one', () => {
    expect(fingerprint('server', 'No record abc123def456 (3)')).toBe(fingerprint('server', 'No record zzz999yyy888 (41)'));
    expect(fingerprint('server', 'a is undefined')).not.toBe(fingerprint('server', 'b is undefined'));
    expect(fingerprint('server', 'a')).not.toBe(fingerprint('browser', 'a'));
  });

  it('refuses what says nothing, and cuts what is long', () => {
    for (const raw of [null, 'x', [], {}, { message: 3 }, { message: '  ' }]) expect(checkReport('browser', raw)).toBeNull();
    expect(checkReport('browser', { message: 'x'.repeat(9000), stack: 'y'.repeat(9000) })).toMatchObject({ message: 'x'.repeat(500), stack: 'y'.repeat(4000) });
  });

  it('names the browser and no more', () => {
    expect(browserName('Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 Edg/140.0.1')).toBe('Edge 140 · Windows');
    expect(browserName('Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605 (KHTML, like Gecko) Version/19.0 Mobile Safari/604.1')).toBe('Safari 19 · iPhone');
  });
});
