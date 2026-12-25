import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PublicUser } from '#shared/types/school';
import type { FromServer } from '~/lib/arduino/live/protocol';
import { LiveDelay } from '~/lib/arduino/live/delay';
import { applyDesignEvent, applyModelPatch, clone, diffModel, initialDesignState } from '~/lib/design/course/state';
import type { DesignEvent } from '~/lib/design/course/types';
import { checkDesignEvents, checkDesignOp, checkDesignStage, checkDesignTouch } from '~/lib/design/live/check';
import { dropLooseItems, ModelGuest, withStep } from '~/lib/design/live/merge';
import type { DesignLive } from '~/lib/design/live/protocol';
import { addShape, emptyModel, itemOf, itemsProblem } from '~/lib/design/model';
import { type DesignItem, type DesignModel, MAX_DESIGN_ITEMS } from '~/types/design';
import { type LiveConnection, LiveRoom } from '../../server/utils/live-room';

const box = (id: string, x = 0, more: Partial<DesignItem> = {}): DesignItem => ({ id, kind: 'box', size: [20, 20, 20], pos: [x, 0, 10], rot: [0, 0, 0], ...more });
const modelOf = (...items: DesignItem[]): DesignModel => ({ format: 1, unit: 'mm', items });
const ids = (model: DesignModel) => model.items.map(item => item.id).sort();

/** The owner's side, as useDesignLive applies a step. */
function own(model: DesignModel, step: Parameters<typeof withStep>[1]): DesignEvent[] {
  const next = withStep(model, step);
  const patch = next && diffModel(model, next);
  if (!patch) return [];
  applyModelPatch(model, patch);
  return [{ t: 0, a: 'model', p: patch }];
}

describe('two people on one model', () => {
  it('keeps the changes of both, on different objects', () => {
    const owner = modelOf(box('a'), box('b', 50));
    const guest = new ModelGuest(owner);
    let shown = clone(owner);
    shown.items[1]!.pos[0] = 80;
    const step = guest.next(shown)!;
    owner.items[0]!.pos[0] = -30;
    const before: DesignEvent[] = [{ t: 0, a: 'model', p: { s: [clone(owner.items[0]!)] } }];
    shown = guest.receive(before, false, shown);
    expect(itemOf(shown, 'b')!.pos[0]).toBe(80);
    shown = guest.receive(own(owner, step), true, shown);
    expect(shown).toEqual(owner);
    expect(owner.items.map(item => item.pos[0])).toEqual([-30, 80]);
    expect(guest.next(shown)).toBeNull();
  });

  it('keeps the last change of the same object, and both end alike', () => {
    const owner = modelOf(box('a'));
    const guest = new ModelGuest(owner);
    let shown = clone(owner);
    shown.items[0]!.pos[0] = 5;
    const step = guest.next(shown)!;
    owner.items[0]!.pos[0] = 99;
    shown = guest.receive([{ t: 0, a: 'model', p: { s: [clone(owner.items[0]!)] } }], false, shown);
    shown = guest.receive(own(owner, step), true, shown);
    expect(shown).toEqual(owner);
    expect(owner.items[0]!.pos[0]).toBe(5);
  });

  it('does not lose what is changed while a step is on its way', () => {
    const owner = modelOf(box('a'));
    const guest = new ModelGuest(owner);
    let shown = clone(owner);
    shown.items[0]!.pos[0] = 5;
    const step = guest.next(shown)!;
    shown.items.push(box('c', 70));
    expect(guest.next(shown)).toBeNull();
    shown = guest.receive(own(owner, step), true, shown);
    expect(ids(shown)).toEqual(['a', 'c']);
    expect(guest.next(shown)).toEqual({ s: [box('c', 70)] });
  });

  it('gives the guest the true model back when a step is refused', () => {
    const owner = modelOf(...Array.from({ length: MAX_DESIGN_ITEMS }, (_, i) => box(`b${i}`, i)));
    const guest = new ModelGuest(owner);
    const shown = clone(owner);
    shown.items.push(box('extra'));
    const step = guest.next(shown)!;
    expect(withStep(owner, step)).toBeNull();
    expect(ids(guest.receive([], true, shown))).toEqual(ids(owner));
  });

  it('never leaves an object in a group that is gone, nor an empty group', () => {
    const group = box('g', 0, { kind: 'group', props: { base: [20, 20, 20] } });
    const model = modelOf(group, box('in', 0, { parent: 'g' }), box('out', 0, { parent: 'lost' }), box('alone', 0, { kind: 'group' }));
    dropLooseItems(model);
    expect(ids(model)).toEqual(['g', 'in']);
    // One deletes the group while the other adds something to it.
    const next = withStep(modelOf(), { s: [box('late', 0, { parent: 'g' })] })!;
    expect(next.items).toEqual([]);
  });

  it('ends alike after many crossed changes', () => {
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const owner = emptyModel();
    for (let i = 0; i < 4; i++) addShape(owner, 'box', [i * 30, 0]);
    const guest = new ModelGuest(owner);
    let shown = clone(owner);
    let inflight: ReturnType<ModelGuest['next']> = null;
    const change = (model: DesignModel) => {
      const item = model.items[Math.floor(random() * model.items.length)];
      const what = random();
      if (what < 0.2 || !item) addShape(model, 'box', [Math.round(random() * 100), 0]);
      else if (what < 0.35) model.items = model.items.filter(other => other !== item);
      else item.pos = [Math.round(random() * 100), Math.round(random() * 100), 10];
    };
    for (let turn = 0; turn < 300; turn++) {
      if (random() < 0.5) change(shown);
      inflight ??= guest.next(shown);
      if (random() < 0.5) {
        const before = clone(owner);
        change(owner);
        const patch = diffModel(before, owner);
        if (patch) shown = guest.receive([{ t: 0, a: 'model', p: patch }], false, shown);
      }
      if (inflight && random() < 0.5) {
        shown = guest.receive(own(owner, inflight), true, shown);
        inflight = null;
      }
    }
    for (let i = 0; i < 3; i++) {
      inflight ??= guest.next(shown);
      if (inflight) shown = guest.receive(own(owner, inflight), true, shown);
      inflight = null;
    }
    const byId = (model: DesignModel) => [...model.items].sort((a, b) => a.id.localeCompare(b.id));
    expect(byId(shown)).toEqual(byId(owner));
    expect(itemsProblem(owner.items)).toBeNull();
  });
});

describe('what a browser sends during a 3D live', () => {
  it('keeps only what the workshop knows of a step', () => {
    const op = checkDesignOp({ k: 'step', step: { s: [{ ...box('a'), evil: '<b>' }], d: ['b'], o: ['x'] }, extra: 1 })!;
    expect(op).toEqual({ k: 'step', step: { s: [box('a')], d: ['b'] } });
  });

  it.each([
    null, [], { k: 'run' }, { k: 'step' }, { k: 'step', step: { s: 'a' } }, { k: 'step', step: { s: [{ ...box('a'), pos: [NaN, 0, 0] }] } },
    { k: 'step', step: { s: [box('a', 0, { kind: 'bomb' as never })] } }, { k: 'step', step: { d: ['../x'] } },
    { k: 'step', step: { d: Array.from({ length: MAX_DESIGN_ITEMS + 1 }, () => 'a') } },
  ])('refuses the step %#', op => expect(checkDesignOp(op)).toBeNull());

  it('cleans a pointer', () => {
    expect(checkDesignTouch({ pointer: { p: [1, 2, 3], x: 'no' } })).toEqual({ pointer: { p: [1, 2, 3] } });
    expect(checkDesignTouch({ pointer: { on: 'shape-box', x: 1, y: 2 } })).toEqual({ pointer: { on: 'shape-box', x: 1, y: 2 } });
    expect(checkDesignTouch({ pointer: { p: [1, 2, 1e99] } })).toEqual({ pointer: null });
    expect(checkDesignTouch(3)).toBeNull();
  });

  it('refuses a workshop or events it cannot show', () => {
    const state = initialDesignState(modelOf(box('a')));
    expect(checkDesignStage({ state, more: 1 })).toEqual({ state });
    expect(checkDesignStage({ state: { ...state, model: modelOf(box('a'), box('a')) } })).toBeNull();
    expect(checkDesignStage({ state: { ...state, ui: { ...state.ui, tool: 'saw' } } })).toBeNull();
    expect(checkDesignEvents([{ t: 1, a: 'model', p: { s: [box('b')] } }, { t: 2, a: 'ui:click' }])).toBe(true);
    expect(checkDesignEvents([{ t: 1, a: 'model', p: { o: ['a', 'a'] } }])).toBe(false);
    expect(checkDesignEvents([{ t: 'x', a: 'ui:click' }])).toBe(false);
    expect(checkDesignEvents([{ t: 1, a: 'code', p: { o: 0, d: 0, s: '' } }])).toBe(false);
  });
});

describe('the delay of those who follow', () => {
  it('spaces the events as they happened, and starts again after a pause', () => {
    const delay = new LiveDelay<{ t: number }>();
    delay.add([{ t: 0 }], undefined, 1000);
    delay.add([{ t: 100 }], undefined, 1180);
    expect(delay.next(1200)).toBeNull();
    expect(delay.next(1250)!.events[0]!.t).toBe(0);
    expect(delay.next(1300)).toBeNull();
    expect(delay.next(1350)!.events[0]!.t).toBe(100);
    delay.add([{ t: 200 }], undefined, 9000);
    expect(delay.next(9200)).toBeNull();
    expect(delay.next(9250)).not.toBeNull();
  });
});

const person = (id: string): PublicUser => ({ id, username: id, name: '', face: { color: 'slate', eyes: 'calm', mouth: 'flat' }, bio: '' });

class Browser implements LiveConnection {
  got: FromServer<DesignLive>[] = [];
  constructor(readonly user: PublicUser | null) {}
  send(data: string | Uint8Array) { if (typeof data === 'string') this.got.push(JSON.parse(data) as FromServer<DesignLive>); }
  close() { /* nothing to close */ }
  last<M extends FromServer['m']>(m: M) {
    return this.got.filter((x): x is Extract<FromServer<DesignLive>, { m: M }> => x.m === m).at(-1);
  }
}

describe('the room of a 3D live', () => {
  let room: LiveRoom;
  let host: Browser;
  let ended: string[];
  const say = (who: Browser, message: object) => room.receive(who, JSON.stringify(message));
  const enter = (id: string | null) => {
    const browser = new Browser(id ? person(id) : null);
    room.join(browser);
    return browser;
  };
  beforeEach(() => {
    vi.useFakeTimers();
    ended = [];
    room = new LiveRoom({ id: 'l', title: 'T', author: person('host'), workshop: 'design', onEnd: reason => ended.push(reason) });
    host = new Browser(person('host'));
    room.join(host, true);
    say(host, { m: 'open', stage: { state: initialDesignState(modelOf(box('a'))) } });
  });
  afterEach(() => { vi.useRealTimers(); });

  it('gives whoever joins the model as it is now', () => {
    say(host, { m: 'ev', events: [{ t: 1, a: 'model', p: { s: [box('b', 30)] } }] });
    const { stage } = enter(null).last('hello')!;
    expect(ids(stage!.state.model)).toEqual(['a', 'b']);
    applyDesignEvent(stage!.state, { t: 2, a: 'model', p: { d: ['a'] } });
    expect(ids(stage!.state.model)).toEqual(['b']);
  });

  it('does not open an Arduino workshop', () => {
    const other = new LiveRoom({ id: 'm', title: 'T', author: person('host'), workshop: 'design' });
    const browser = new Browser(person('host'));
    other.join(browser, true);
    other.receive(browser, JSON.stringify({ m: 'open', stage: { state: { montage: { format: 1, parts: [], wires: [], code: { text: '' } }, ui: {} }, programs: {}, rev: 0 } }));
    expect(other.isOpen).toBe(false);
    other.end('finished');
  });

  it('passes on the changes and the pointer of those who have control only', () => {
    const lea = enter('lea');
    const op = { m: 'op', op: { k: 'step', step: { d: ['a'] } } };
    say(lea, op);
    expect(host.last('op')).toBeUndefined();
    say(host, { m: 'control', to: 'lea', on: true });
    say(lea, op);
    expect(host.last('op')).toMatchObject({ from: 'lea', op: { k: 'step', step: { d: ['a'] } } });
    say(lea, { m: 'touch', touch: { pointer: { p: [1, 2, 0] } } });
    expect(host.last('touch')).toMatchObject({ name: 'lea', touch: { pointer: { p: [1, 2, 0] } } });
  });

  it('shows the model of a learner who agreed', () => {
    const lea = enter('lea');
    say(host, { m: 'ask-share', to: 'lea' });
    say(lea, { m: 'share', stage: { state: initialDesignState(modelOf(box('hers'))) } });
    expect(ids(host.last('share')!.stage.state.model)).toEqual(['hers']);
    say(lea, { m: 'ev', events: [{ t: 1, a: 'model', p: { s: [box('more')] } }] });
    expect(host.last('share-ev')!.events).toHaveLength(1);
  });

  it('ends the live of a model that grows without limit', () => {
    const many = (from: number) => Array.from({ length: 300 }, (_, i) => box(`x${from + i}`));
    say(host, { m: 'ev', events: [{ t: 1, a: 'model', p: { s: many(0) } }] });
    expect(ended).toEqual([]);
    say(host, { m: 'ev', events: [{ t: 2, a: 'model', p: { s: many(300) } }] });
    expect(ended).toEqual(['finished']);
  });

  it('has no use for a compiled program', () => {
    const lea = enter('lea');
    say(host, { m: 'prog', id: 'p1', program: { hex: ':00', flash: {}, ram: {} } });
    expect(lea.last('prog')).toBeUndefined();
  });
});
