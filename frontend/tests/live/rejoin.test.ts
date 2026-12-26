import { describe, expect, it } from 'vitest';
import { initialCourseState } from '~/lib/arduino/course/state';
import { MontageGuest } from '~/lib/arduino/live/merge';
import { ModelGuest } from '~/lib/design/live/merge';
import type { ArduinoMontage } from '~/types/arduino';
import type { DesignModel } from '~/types/design';

const montage = (text: string, ids: string[] = []): ArduinoMontage => initialCourseState({
  format: 1, code: { mode: 'text', text }, wires: [], parts: ids.map(id => ({ id, type: 'led' as const, x: 1, y: 1, rot: 0 as const, props: {} })),
}).montage;
const ids = (m: ArduinoMontage) => m.parts.map(part => part.id).sort();

describe('a learner with control whose connection was lost', () => {
  it('keeps what they did, and takes what the instructor did', () => {
    const guest = new MontageGuest(montage('ab', ['x', 'y']), 0);
    const shown = montage('ab MINE', ['x', 'y', 'mine']);
    guest.next(shown); // on its way, never arrived
    const next = guest.rejoin(montage('HOST ab', ['x', 'host']), 3, shown);
    expect(next.code.text).toBe('HOST ab MINE');
    expect(ids(next)).toEqual(['host', 'mine', 'x']);
    const step = guest.next(next)!;
    expect(step.rev).toBe(3);
    expect(step.code!.s).toBe(' MINE');
    expect(step.circuit!.ps!.map(part => part.id)).toEqual(['mine']);
  });

  it('does not write its text twice when only the answer was lost', () => {
    const guest = new MontageGuest(montage('ab'), 0);
    guest.next(montage('ab one'));
    const next = guest.rejoin(montage('ab one'), 1, montage('ab one two'));
    expect(next.code.text).toBe('ab one two');
    expect(guest.next(next)!.code!.s).toBe(' two');
  });

  it('has nothing to send when nothing was done', () => {
    const guest = new MontageGuest(montage('ab'), 0);
    expect(guest.pending(montage('ab'))).toBe(false);
    expect(guest.next(guest.rejoin(montage('abc'), 1, montage('ab')))).toBeNull();
  });

  it('goes on after a refused change', () => {
    const guest = new MontageGuest(montage('ab'), 0);
    guest.next(montage('ab too big'));
    expect(guest.pending(montage('ab too big'))).toBe(true);
    const back = guest.refused();
    expect(back.code.text).toBe('ab');
    expect(guest.next(montage('ab', ['led']))!.circuit).toBeDefined();
  });

  it('does the same with a 3D model', () => {
    const item = (id: string) => ({ id, name: id, kind: 'box', at: [0, 0, 0], rot: [0, 0, 0], props: { w: 1, d: 1, h: 1 } });
    const model = (...names: string[]) => ({ format: 1, items: names.map(item) }) as unknown as DesignModel;
    const guest = new ModelGuest(model('a'));
    guest.next(model('a', 'mine'));
    expect(guest.pending(model('a', 'mine'))).toBe(true);
    // The rules of a model decide on what is kept: with one that breaks them, the owner's stays.
    expect(guest.rejoin(model('a', 'host'), model('a', 'mine')).items.map(one => one.id)).toContain('host');
  });
});
