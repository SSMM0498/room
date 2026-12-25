import { describe, expect, it } from 'vitest';
import { maxBodyBytes, refuseBody } from '../../server/utils/body-limit';
import { montageInput, preSort, preSortChange, tutorialInput, unheardVoice } from '../../server/utils/presort';
import { oneAtATime } from '../../server/utils/turns';

const OLD = '2020-01-01 00:00:00.000Z';
const montage = (extra: object = {}, code = 'void loop() {}') => montageInput({ title: 'Une lampe', description: 'Une lampe qui clignote', circuit: { parts: [], code: { text: code } }, ...extra }, OLD);

describe('a change to a content that is online', () => {
  it('stays online when nothing is wrong with it', async () => {
    expect((await preSortChange(montage(), montage({ title: 'Deux lampes' }))).verdict).toBe('publish');
  });

  it('is held or refused as a new content would be', async () => {
    expect(await preSortChange(montage(), montage({ description: 'Venez voir www.example.com maintenant' }))).toEqual({ verdict: 'review', reasons: ['contains-links'] });
    expect((await preSortChange(montage(), montage({}, '// casino'))).verdict).toBe('refuse');
    // A link that was accepted says nothing of the next one.
    expect((await preSortChange(montage({ description: 'Voir https://a.example/ pour la suite' }), montage({ description: 'Voir https://b.example/ pour la suite' }))).verdict).toBe('review');
  });

  it('is not held again for a short description that was accepted', async () => {
    const short = { description: '' };
    expect((await preSortChange(montage(short), montage(short, 'int a;'))).verdict).toBe('publish');
    expect((await preSortChange(montage(), montage(short))).verdict).toBe('review');
  });

  it('looks at a new recording: its length and its titles', async () => {
    const course = { title: 'Un tutoriel', description: 'Pour apprendre à souder', duration: 60_000, parts: [], chapters: [{ title: 'Un' }], checkpoints: [] };
    const change = async (extra: object) => (await preSortChange(tutorialInput(course, OLD), tutorialInput({ ...course, ...extra }, OLD))).verdict;
    expect(await change({ duration: 90_000 })).toBe('publish');
    expect(await change({ duration: 0 })).toBe('refuse');
    expect(await change({ checkpoints: [{ title: 'Allez sur www.example.com' }] })).toBe('review');
  });
});

it('a voice replaced since the last publication always goes to an administrator', () => {
  const good = preSort(montage());
  expect(good.verdict).toBe('publish');
  expect(unheardVoice({ voice_unheard: true }, good)).toEqual({ verdict: 'review', reasons: ['voice-changed'] });
  expect(unheardVoice({ voice_unheard: false }, good)).toBe(good);
  expect(unheardVoice({ voice_unheard: true }, preSort(montage({}, '// casino'))).verdict).toBe('refuse');
});

describe('the size of a request', () => {
  it('depends on its address', () => {
    expect(maxBodyBytes('PUT', '/api/courses/abc/upload/def?offset=0')).toBe(4 * 1024 * 1024);
    expect(maxBodyBytes('PATCH', '/api/montages/abc')).toBeGreaterThan(2 * 1024 * 1024);
    for (const path of ['/api/arduino/compile', '/api/montages/abc/publish', '/api/courses/abc/upload/start', '/']) expect(maxBodyBytes('POST', path)).toBe(256 * 1024);
  });

  it('is refused before it is read, and must be announced', () => {
    expect(refuseBody('POST', '/api/arduino/compile', { length: '40000000' })).toBe(413);
    expect(refuseBody('POST', '/api/arduino/compile', { encoding: 'chunked' })).toBe(411);
    expect(refuseBody('POST', '/api/arduino/compile', { length: '100000' })).toBeNull();
    expect(refuseBody('GET', '/', {})).toBeNull();
  });
});

describe('oneAtATime', () => {
  it('runs in order, and goes on after a failure', async () => {
    const seen: number[] = [];
    const work = (n: number, ms: number) => oneAtATime('k', async () => {
      await new Promise(done => setTimeout(done, ms));
      seen.push(n);
      if (n === 1) throw new Error('no');
    });
    await Promise.allSettled([work(1, 20), work(2, 1), work(3, 0)]);
    expect(seen).toEqual([1, 2, 3]);
  });
});
