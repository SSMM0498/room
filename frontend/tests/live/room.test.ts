import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PublicUser } from '#shared/types/school';
import type { FromServer } from '~/lib/arduino/live/protocol';
import { HOST_GRACE_MS, MAX_CONTROL, MAX_PROGRAMS, SILENCE_MS, VOICE_BYTES } from '~/lib/arduino/live/protocol';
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

  it('asks for the whole workshop when it cannot take some events, rather than leaving the others behind', () => {
    const lea = enter('lea');
    say(host, { m: 'ev', events: [{ t: 1, a: 'code', p: { o: 0, d: 0, s: 'x' } }, { t: 1, a: 'ui:desk', p: { unknown: 1 } }] });
    expect(lea.count('ev')).toBe(0);
    expect(host.last('error')).toEqual({ m: 'error', code: 'refused', what: 'ev' });
    const whole = stage();
    whole.state.montage.code.text = 'xab';
    say(host, { m: 'open', stage: whole });
    expect(lea.last('open')!.stage.state.montage.code.text).toBe('xab');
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

  it('answers whoever asks if it is there, and closes the connections that went silent', () => {
    const visitor = enter(null);
    const lea = enter('lea');
    say(visitor, { m: 'ping' });
    expect(visitor.count('pong')).toBe(1);
    for (let i = 0; i < 10; i++) {
      vi.advanceTimersByTime(SILENCE_MS / 3);
      say(host, { m: 'ping' });
      say(lea, { m: 'ping' });
    }
    expect(visitor.closed).toBe(true);
    expect([host.closed, lea.closed, room.viewers]).toEqual([false, false, 1]);
  });

  it('gives control back to a learner who returns quickly, not later', () => {
    const lea = enter('lea');
    say(host, { m: 'control', to: 'lea', on: true });
    room.leave(lea);
    expect(room.view().people).toEqual([]);
    const back = enter('lea');
    expect(back.last('hello')!.room.people[0]!.control).toBe(true);
    room.leave(back);
    vi.advanceTimersByTime(HOST_GRACE_MS + 1);
    say(host, { m: 'ping' });
    expect(enter('lea').last('hello')!.room.people[0]!.control).toBe(false);
  });

  it('does not count the absent among those who have control', () => {
    for (let i = 0; i < MAX_CONTROL; i++) {
      enter(`p${i}`);
      say(host, { m: 'control', to: `p${i}`, on: true });
    }
    const gone = enter('p0');
    say(host, { m: 'control', to: 'p0', on: true });
    room.leave(gone);
    enter('lea');
    say(host, { m: 'control', to: 'lea', on: true });
    expect(enter('p0').last('hello')!.room.people.filter(p => p.control).map(p => p.id).sort()).toEqual(['lea', 'p1', 'p2']);
  });

  it('lets go of the buttons of a learner who loses control or the connection', () => {
    const press = { m: 'op', op: { k: 'press', id: 'b1', down: true } };
    const lea = enter('lea');
    say(host, { m: 'control', to: 'lea', on: true });
    say(lea, press);
    say(host, { m: 'control', to: 'lea', on: false });
    expect(host.last('op')!.op).toEqual({ k: 'press', id: 'b1', down: false });
    say(host, { m: 'control', to: 'lea', on: true });
    say(lea, press);
    room.leave(lea);
    expect(host.last('op')!.op).toEqual({ k: 'press', id: 'b1', down: false });
    expect(host.count('op')).toBe(4);
  });

  it('says so when it cannot take a workshop or a change', () => {
    const big = 'x'.repeat(400_001);
    const lea = enter('lea');
    say(host, { m: 'control', to: 'lea', on: true });
    say(lea, { m: 'op', op: { k: 'step', step: { rev: 0, code: { o: 0, d: 0, s: big } } } });
    expect(lea.last('error')).toEqual({ m: 'error', code: 'refused', what: 'op' });
    const heavy = stage();
    heavy.state.montage.code.text = big;
    say(host, { m: 'open', stage: heavy });
    expect(host.last('error')).toEqual({ m: 'error', code: 'refused', what: 'open' });
    expect(room.ended).toBe(false);
  });

  it('gives neither control nor a request to a small screen', () => {
    const lea = enter('lea');
    say(host, { m: 'control', to: 'lea', on: true });
    say(lea, { m: 'small', on: true });
    expect(room.view().people[0]).toMatchObject({ small: true, control: false });
    say(host, { m: 'control', to: 'lea', on: true });
    say(host, { m: 'ask-share', to: 'lea' });
    expect(room.view().people[0]!.control).toBe(false);
    expect(room.view().asked).toBeNull();
  });

  it('puts a suspended account out, and keeps it out', () => {
    const lea = enter('lea');
    room.suspend('lea');
    expect([lea.last('end')!.reason, lea.closed]).toEqual(['suspended', true]);
    expect(enter('lea').closed).toBe(true);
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

  describe('what one person sends', () => {
    const text = () => enter(null).last('hello')!.stage!.state.montage.code.text;
    const flush = () => vi.advanceTimersByTime(1000);

    it('cannot copy the program into itself', () => {
      say(host, { m: 'ev', events: [{ t: 1, a: 'code', p: { o: -1, d: -1000, s: '' } }] });
      say(host, { m: 'ev', events: [{ t: 1, a: 'code', p: { o: 0, d: -2, s: '' } }] });
      expect(text()).toBe('ab');
    });

    it('cannot repeat the parts of the circuit', () => {
      const part = { id: 'a', type: 'led', x: 0, y: 0, rot: 0 };
      say(host, { m: 'ev', events: [{ t: 1, a: 'circuit', p: { ps: [part] } }] });
      say(host, { m: 'ev', events: [{ t: 1, a: 'circuit', p: { po: ['a', 'a', 'a'] } }] });
      expect(enter(null).last('hello')!.stage!.state.montage.parts).toHaveLength(1);
    });

    it('ends a live whose workshop grows without end', () => {
      const viewer = enter(null);
      for (let i = 0; i < 40 && !room.ended; i++) {
        say(host, { m: 'ev', events: [{ t: i, a: 'code', p: { o: 0, d: 0, s: 'x'.repeat(100_000) } }] });
        flush();
      }
      expect(room.ended).toBe(true);
      expect(viewer.last('end')!.reason).toBe('finished');
      expect(JSON.stringify(viewer.got).length).toBeLessThan(2_500_000);
    });

    it('goes on for hours of ordinary work', () => {
      for (let i = 0; i < 2000; i++) {
        say(host, { m: 'ev', events: [{ t: i, a: 'code', p: { o: 0, d: i ? 1000 : 0, s: 'y'.repeat(1000) } }, { t: i, a: 'sim:start', p: { program: 'p' } }, { t: i, a: 'sim:out', p: { s: 'z'.repeat(5000) } }] });
        flush();
      }
      expect(room.ended).toBe(false);
      expect(host.closed).toBe(false);
    });

    it('keeps the last programs only, and the one that runs', () => {
      const program = { hex: ':00', flash: { used: 1, max: 2 }, ram: { used: 1, max: 2 } };
      say(host, { m: 'prog', id: 'first', program });
      say(host, { m: 'ev', events: [{ t: 1, a: 'sim:start', p: { program: 'first' } }] });
      for (let i = 0; i < 40; i++) say(host, { m: 'prog', id: `p${i}`, program });
      const kept = Object.keys(enter(null).last('hello')!.stage!.programs);
      expect(kept).toHaveLength(MAX_PROGRAMS + 1);
      expect(kept).toContain('first');
      expect(kept).toContain('p39');
    });

    it('closes the connection of a visitor who sends a lot, and of an instructor who floods', () => {
      const visitor = enter(null);
      say(visitor, { m: 'say', text: 'x'.repeat(5000) });
      expect(visitor.closed).toBe(true);
      for (let i = 0; i < 10; i++) say(host, { m: 'op', op: 'x'.repeat(1_000_000) });
      expect(host.closed).toBe(true);
    });
  });
});
