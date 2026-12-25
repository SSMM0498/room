import { describe, expect, it } from 'vitest';
import { accountAgeMs, preSort, type PreSortInput } from '../../server/utils/presort';

const good: PreSortInput = {
  title: 'Blinking an LED with millis',
  description: 'We build a circuit with one LED and make it blink without delay().',
  duration: 5 * 60_000,
  chapterCount: 3,
  partCount: 2,
  eventCount: 400,
  texts: ['Wiring', 'The code'],
  authorAgeMs: 10 * 24 * 3600_000,
  subject: 'recording',
};

describe('preSort', () => {
  it('publishes a regular submission', () => {
    expect(preSort(good)).toEqual({ verdict: 'publish', reasons: [] });
  });

  it('refuses an empty recording', () => {
    expect(preSort({ ...good, eventCount: 0 })).toEqual({ verdict: 'refuse', reasons: ['empty-recording'] });
    expect(preSort({ ...good, duration: 0 }).reasons).toContain('empty-recording');
  });

  it('refuses a recording shorter than 20 seconds', () => {
    expect(preSort({ ...good, duration: 19_999 }).reasons).toEqual(['recording-too-short']);
    expect(preSort({ ...good, duration: 20_000 }).verdict).toBe('publish');
  });

  it('refuses blocked words in French and English, as whole words only', () => {
    expect(preSort({ ...good, title: 'This is shit really' }).verdict).toBe('refuse');
    expect(preSort({ ...good, description: 'Quelle bande de connard dans ce tuto' }).verdict).toBe('refuse');
    expect(preSort({ ...good, title: 'Classic Hitchhiker shiitake wiring' }).verdict).toBe('publish');
  });

  it('holds links for review', () => {
    expect(preSort({ ...good, description: `${good.description} See https://example.com` })).toEqual({
      verdict: 'review', reasons: ['contains-links'],
    });
  });

  it('holds very short titles and descriptions', () => {
    expect(preSort({ ...good, title: 'LED' }).reasons).toEqual(['title-too-short']);
    expect(preSort({ ...good, description: 'short' }).reasons).toEqual(['description-too-short']);
  });

  it('holds a long recording without chapters, not a short one', () => {
    expect(preSort({ ...good, chapterCount: 0, duration: 11 * 60_000 }).reasons).toEqual(['no-chapters']);
    expect(preSort({ ...good, chapterCount: 0, duration: 9 * 60_000 }).verdict).toBe('publish');
  });

  it('holds accounts younger than 24 hours', () => {
    expect(preSort({ ...good, authorAgeMs: 3600_000 }).reasons).toEqual(['new-account']);
  });

  it('ignores the recording checks for a montage', () => {
    const montage = { ...good, subject: 'montage' as const, duration: 0, eventCount: 0, chapterCount: 0 };
    expect(preSort(montage).verdict).toBe('publish');
  });

  it('refusing wins over holding', () => {
    expect(preSort({ ...good, title: 'x', eventCount: 0 }).verdict).toBe('refuse');
  });
});

describe('accountAgeMs', () => {
  it('reads the PocketBase date format', () => {
    const now = Date.parse('2026-01-02T00:00:00Z');
    expect(accountAgeMs('2026-01-01 00:00:00.000Z', now)).toBe(24 * 3600_000);
  });
});
