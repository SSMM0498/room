import { describe, expect, it } from 'vitest';
import { defaultFace, toFace } from '../../shared/utils/face';

describe('the avatar of an account', () => {
  it('is always the same for the same account, and differs between accounts', () => {
    expect(defaultFace('u5e2wf2lsk6')).toEqual(defaultFace('u5e2wf2lsk6'));
    const faces = new Set(Array.from({ length: 200 }, (_, i) => JSON.stringify(defaultFace(`account-${i}`))));
    expect(faces.size).toBeGreaterThan(60);
    for (const face of faces) expect(toFace(JSON.parse(face))).not.toBeNull();
  });

  it('refuses what it does not know', () => {
    expect(toFace({ color: 'mint', eyes: 'wink', mouth: 'cat', extra: 1 })).toEqual({ color: 'mint', eyes: 'wink', mouth: 'cat' });
    for (const bad of [null, '', 'mint', [], { color: 'mint' }, { color: 'url(x)', eyes: 'open', mouth: 'flat' }]) expect(toFace(bad)).toBeNull();
  });
});
