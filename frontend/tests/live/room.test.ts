import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PublicUser } from '#shared/types/school';
import type { FromServer } from '~/lib/arduino/live/protocol';
import { HOST_GRACE_MS, MAX_CONTROL, VOICE_BYTES } from '~/lib/arduino/live/protocol';
import { initialCourseState } from '~/lib/arduino/course/state';
import { type LiveConnection, LiveRoom } from '../../server/utils/live-room';

const person = (id: string): PublicUser => ({ id, username: id, name: '', face: { color: 'slate', eyes: 'calm', mouth: 'flat' }, bio: '' });
const stage = () => ({ state: initialCourseState({ format: 1, parts: [], wires: [], code: { mode: 'text', text: 'ab' } }), programs: {}, rev: 0 });

class Browser implements LiveConnection {
  got: FromServer[] = [];
  voice = 0;
  closed = false;
  constructor(readonly user: PublicUser | null) {}
  send(data: string | Uint8Array) {
    if (typeof data === 'string') this.got.push(JSON.parse(data) as FromServer);
    else this.voice++;
  }

  close() { this.closed = true; }
  last<M extends FromServer['m']>(m: M) {
    return this.got.filter((x): x is Extract<FromServer, { m: M }> => x.m === m).at(-1);
  }

  count(m: FromServer['m']) { return this.got.filter(x => x.m === m).length; }
}

describe('the room of a live', () => {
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
    room = new LiveRoom({ id: 'l', title: 'T', author: person('host'), onEnd: reason => ended.push(reason) });
    host = new Browser(person('host'));
    room.join(host, true);
    say(host, { m: 'open', stage: stage() });
  });
  afterEach(() => { vi.useRealTimers(); });

  it('gives whoever joins the workshop as it is now', () => {
    say(host, { m: 'ev', events: [{ t: 1, a: 'code', p: { o: 2, d: 0, s: 'c' } }] });
    const hello = enter(null).last('hello')!;
    expect(hello.stage!.state.montage.code.text).toBe('abc');
    expect(hello.stage!.rev).toBe(1);
  });

  it('only makes the author the instructor', () => {
    const thief = new Browser(person('thief'));
    room.join(thief, true);
    expect(thief.last('hello')!.host).toBe(false);
    say(thief, { m: 'ev', events: [{ t: 1, a: 'code', p: { o: 0, d: 2, s: '' } }] });
    say(thief, { m: 'control', to: 'thief', on: true });
    expect(enter(null).last('hello')!.stage!.state.montage.code.text).toBe('ab');
    expect(room.view().people[0]!.control).toBe(false);
  });

  it('lets a visitor watch and nothing else', () => {
    const visitor = enter(null);
    say(visitor, { m: 'say', text: 'hello' });
    expect(host.count('say')).toBe(0);
    room.receive(host, new Uint8Array(VOICE_BYTES));
    expect(visitor.voice).toBe(1);
    room.receive(visitor, new Uint8Array(VOICE_BYTES));
    expect(host.voice).toBe(0);
  });

  it('passes on changes only from those who have control', () => {
    const lea = enter('lea');
    const op = { m: 'op', op: { k: 'run' } };
    say(lea, op);
    expect(host.count('op')).toBe(0);
    say(host, { m: 'control', to: 'lea', on: true });
    say(lea, op);
    expect(host.last('op')).toEqual({ m: 'op', from: 'lea', op: { k: 'run' } });
    say(host, { m: 'control', to: 'lea', on: false });
    say(lea, op);
    expect(host.count('op')).toBe(1);
  });

  it('refuses a malformed change', () => {
    const lea = enter('lea');
    say(host, { m: 'control', to: 'lea', on: true });
    say(lea, { m: 'op', op: { k: 'step', step: { rev: 0, circuit: { ps: [{ id: 'x', type: 'bomb', x: 0, y: 0, rot: 0 }] } } } });
    say(lea, { m: 'op', op: { k: 'step', step: { rev: 0, code: { o: 'a', d: 0, s: '' } } } });
    room.receive(lea, '{not json');
    expect(host.count('op')).toBe(0);
  });

  it('limits how many have control at once', () => {
    for (let i = 0; i <= MAX_CONTROL; i++) {
      enter(`p${i}`);
      say(host, { m: 'control', to: `p${i}`, on: true });
    }
    expect(room.view().people.filter(p => p.control)).toHaveLength(MAX_CONTROL);
    expect(host.last('error')!.code).toBe('full');
  });

  it('shows a learner\'s montage only once asked and accepted', () => {
    const lea = enter('lea');
    say(lea, { m: 'share', stage: stage() });
    expect(host.count('share')).toBe(0);
    say(host, { m: 'ask-share', to: 'lea' });
    say(lea, { m: 'share', stage: stage() });
    expect(host.last('share')!.from).toBe('lea');
    say(host, { m: 'op', op: { k: 'run' } });
    expect(lea.last('op')!.from).toBe('host');
    say(lea, { m: 'ev', events: [{ t: 0, a: 'sim:stop' }] });
    expect(host.count('share-ev')).toBe(1);
    room.leave(lea);
    expect(room.view().sharing).toBeNull();
  });

  it('slows down whoever writes too fast, and removes messages', () => {
    const lea = enter('lea');
    say(lea, { m: 'say', text: ' Pourquoi 220 ohms ? ' });
    say(lea, { m: 'say', text: 'encore' });
    expect(lea.last('error')!.code).toBe('too-fast');
    expect(host.last('say')!.message.text).toBe('Pourquoi 220 ohms ?');
    say(host, { m: 'unsay', id: host.last('say')!.message.id });
    expect(enter(null).last('hello')!.messages).toEqual([]);
  });

  it('keeps out someone who was expelled', () => {
    const lea = enter('lea');
    say(host, { m: 'expel', to: 'lea' });
    expect(lea.last('end')!.reason).toBe('expelled');
    expect(enter('lea').closed).toBe(true);
  });

  it('keeps one browser per account', () => {
    const first = enter('lea');
    say(host, { m: 'control', to: 'lea', on: true });
    enter('lea');
    expect(first.last('end')!.reason).toBe('replaced');
    room.leave(first);
    expect(room.view().people).toHaveLength(1);
    expect(room.view().people[0]!.control).toBe(false);
  });

  it('waits a minute for an instructor who lost the connection', () => {
    room.leave(host);
    vi.advanceTimersByTime(HOST_GRACE_MS - 1000);
    room.join(host, true);
    vi.advanceTimersByTime(HOST_GRACE_MS);
    expect(ended).toEqual([]);
    room.leave(host);
    vi.advanceTimersByTime(HOST_GRACE_MS);
    expect(ended).toEqual(['finished']);
  });
});
