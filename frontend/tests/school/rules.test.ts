import { describe, expect, it } from 'vitest';
import type { RecordModel } from 'pocketbase';
import { mayChangeStatus } from '../../server/utils/presort';
import { authorMayMove, canRead, slugify } from '../../server/utils/school';

const user = (id: string, role = 'learner') => ({ id, role }) as unknown as RecordModel;

describe('canRead', () => {
  it('lets anyone read public and unlisted content', () => {
    expect(canRead({ status: 'public', author: 'a' }, null)).toBe(true);
    expect(canRead({ status: 'unlisted', author: 'a' }, null)).toBe(true);
  });

  it('hides drafts, reviews and archives from others, shows them to the author and admins', () => {
    for (const status of ['draft', 'review', 'archived'] as const) {
      expect(canRead({ status, author: 'a' }, null)).toBe(false);
      expect(canRead({ status, author: 'a' }, user('b'))).toBe(false);
      expect(canRead({ status, author: 'a' }, user('a'))).toBe(true);
      expect(canRead({ status, author: 'a' }, user('c', 'admin'))).toBe(true);
    }
  });

  it('shows a removed content to administrators only', () => {
    expect(canRead({ status: 'removed', author: 'a' }, user('a'))).toBe(false);
    expect(canRead({ status: 'removed', author: 'a' }, user('c', 'admin'))).toBe(true);
  });

  it('lets a draft montage be read with its link', () => {
    expect(canRead({ status: 'draft', owner: 'a' }, null, 'montage')).toBe(true);
  });
});

describe('authorMayMove', () => {
  it('never lets an author reach review or removed, nor leave removed', () => {
    expect(authorMayMove('tutorial', 'draft', 'review')).toBe(false);
    expect(authorMayMove('tutorial', 'public', 'removed')).toBe(false);
    expect(authorMayMove('tutorial', 'removed', 'draft')).toBe(false);
  });

  it('keeps the official catalog for administrators', () => {
    expect(authorMayMove('course', 'public', 'draft')).toBe(false);
  });
});

describe('mayChangeStatus', () => {
  const base = { kind: 'tutorial' as const, admin: false, everPublished: true };

  it('lets an author unpublish and archive', () => {
    expect(mayChangeStatus({ ...base, from: 'public', to: 'draft' })).toBe(true);
    expect(mayChangeStatus({ ...base, from: 'unlisted', to: 'archived' })).toBe(true);
  });

  it('lets an author re-publish only what was published before', () => {
    expect(mayChangeStatus({ ...base, from: 'archived', to: 'public' })).toBe(true);
    expect(mayChangeStatus({ ...base, from: 'draft', to: 'unlisted' })).toBe(true);
    expect(mayChangeStatus({ ...base, from: 'draft', to: 'public', everPublished: false })).toBe(false);
  });

  it('does not let an author publish out of review or bring back a removed content', () => {
    expect(mayChangeStatus({ ...base, from: 'review', to: 'public' })).toBe(false);
    expect(mayChangeStatus({ ...base, from: 'review', to: 'draft' })).toBe(true);
    expect(mayChangeStatus({ ...base, from: 'removed', to: 'draft' })).toBe(false);
  });

  it('does not let an author move to review or removed', () => {
    expect(mayChangeStatus({ ...base, from: 'public', to: 'removed' })).toBe(false);
    expect(mayChangeStatus({ ...base, from: 'draft', to: 'review' })).toBe(false);
  });

  it('does not let an author touch the official catalog', () => {
    expect(mayChangeStatus({ ...base, kind: 'course', from: 'public', to: 'draft' })).toBe(false);
  });

  it('lets an administrator set any other status', () => {
    expect(mayChangeStatus({ ...base, admin: true, from: 'removed', to: 'public' })).toBe(true);
    expect(mayChangeStatus({ ...base, admin: true, from: 'review', to: 'removed' })).toBe(true);
    expect(mayChangeStatus({ ...base, admin: true, from: 'public', to: 'public' })).toBe(false);
  });
});

describe('slugify', () => {
  it('makes an address from a title', () => {
    expect(slugify('  Allumer une LED : étape 1 ! ')).toBe('allumer-une-led-etape-1');
    expect(slugify('???')).toBe('untitled');
  });
});
