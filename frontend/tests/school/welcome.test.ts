import { describe, expect, it } from 'vitest';
import type { PathCard } from '../../shared/types/school';
import { arrivalPath, welcomePath } from '../../shared/utils/account';
import { advisePath, WELCOME_LEVELS, WELCOME_SUBJECTS } from '../../app/utils/welcome';

const path = (slug: string, kind: PathCard['kind'] = 'course') => ({ slug, kind, title: slug }) as PathCard;
const ONLINE = ['premiers-pas-avec-arduino', 'comprendre-l-electricite', 'les-composants-electroniques', 'dans-la-tete-d-un-ordinateur', 'programmer-avec-methode'].map(slug => path(slug));

describe('the path advised to a new account', () => {
  it('gives two different paths for every answer', () => {
    for (const subject of WELCOME_SUBJECTS) {
      for (const level of WELCOME_LEVELS) {
        const advice = advisePath(ONLINE, subject, level)!;
        expect(advice.then).not.toBeNull();
        expect(advice.then!.slug).not.toBe(advice.path.slug);
      }
    }
  });

  it('starts with the basics when the subject needs them, and says so', () => {
    const advice = advisePath(ONLINE, 'code', 'never')!;
    expect([advice.path.slug, advice.then!.slug, advice.reason]).toEqual(['premiers-pas-avec-arduino', 'programmer-avec-methode', 'before']);
    expect(advisePath(ONLINE, 'code', 'some')!.reason).toBe('match');
    expect(advisePath(ONLINE, 'arduino', 'ease')!.reason).toBe('further');
    expect(advisePath(ONLINE, 'unsure', 'never')!.reason).toBe('start');
  });

  it('does without the paths that are not online, and never advises one of the Community', () => {
    const others = ONLINE.slice(1);
    expect(advisePath(others, 'code', 'never')).toMatchObject({ path: { slug: 'programmer-avec-methode' }, then: null, reason: 'match' });
    expect(advisePath([path('x', 'tutorial'), path('y')], 'arduino', 'never')).toMatchObject({ path: { slug: 'y' }, reason: 'start' });
    expect(advisePath([path('premiers-pas-avec-arduino', 'tutorial')], 'arduino', 'never')).toBeNull();
    expect(advisePath([], 'arduino', 'never')).toBeNull();
  });
});

describe('the address of the guide', () => {
  it('keeps the page a new account came from', () => {
    expect(welcomePath('/catalog/course/led?x=1&y=2')).toBe('/welcome?redirect=%2Fcatalog%2Fcourse%2Fled%3Fx%3D1%26y%3D2');
  });
  it('has nothing to keep from the home, nor from another site', () => {
    for (const from of [undefined, '', '/', '/fr', '/fr/', '//evil.test', 'https://evil.test']) expect(welcomePath(from)).toBe('/welcome');
  });
});

describe('where a sign-in leads', () => {
  it('opens My learning, unless a page asked for the account', () => {
    for (const from of [undefined, '', '/', '/fr', '//evil.test', '/api/me/export']) expect(arrivalPath(from)).toBe('/me/learning');
    expect(arrivalPath('/fr/shop/cart')).toBe('/fr/shop/cart');
  });
});
