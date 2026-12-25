import { describe, expect, it } from 'vitest';
import type { ArduinoMontage, ArduinoPart } from '~/types/arduino';
import type { CourseEvent } from '~/lib/arduino/course/types';
import { CourseRecorder } from '~/lib/arduino/course/recorder';
import { applyCodeEdit, clone } from '~/lib/arduino/course/state';
import { applyStep, dropLooseWires, moveEdit, MontageGuest, MontageOwner, type MontageStep } from '~/lib/arduino/live/merge';

const part = (id: string, x = 0): ArduinoPart => ({ id, type: 'led', x, y: 0, rot: 0 });
const start = (text = 'void setup() {}'): ArduinoMontage => ({ format: 1, parts: [part('uno'), part('a')], wires: [], code: { mode: 'text', text } });

/** The owner of a montage and its guests, with a network whose messages arrive when the test says so. */
class Net {
  montage: ArduinoMontage;
  private owner = new MontageOwner();
  private batch: CourseEvent[] = [];
  private recorder: CourseRecorder;
  guests: Array<{ shown: ArduinoMontage; side: MontageGuest; inbox: Array<{ events: CourseEvent[]; ack: number | null }>; outbox: MontageStep[] }>;

  constructor(montage: ArduinoMontage, guests: number) {
    this.montage = clone(montage);
    this.recorder = new CourseRecorder({
      montage, locale: 'fr', now: () => 0,
      onEvent: (event) => {
        this.owner.saw(event);
        this.batch.push(event);
      },
    });
    this.recorder.start();
    this.guests = Array.from({ length: guests }, () => ({ shown: clone(montage), side: new MontageGuest(montage, 0), inbox: [], outbox: [] }));
  }

  private flush(ack: number | null) {
    const events = this.batch;
    this.batch = [];
    if (events.length > 0 || ack !== null) this.guests.forEach(guest => guest.inbox.push({ events: clone(events), ack }));
  }

  ownerDoes(change: (montage: ArduinoMontage) => void) {
    change(this.montage);
    this.recorder.captureMontage(this.montage);
    this.flush(null);
  }

  guestDoes(index: number, change: (montage: ArduinoMontage) => void) {
    change(this.guests[index]!.shown);
    this.send(index);
  }

  private send(index: number) {
    const guest = this.guests[index]!;
    const step = guest.side.next(guest.shown);
    if (step) guest.outbox.push(step);
  }

  toOwner(index: number) {
    const step = this.guests[index]!.outbox.shift();
    if (!step) return false;
    applyStep(this.montage, this.owner.place(step));
    dropLooseWires(this.montage);
    this.recorder.captureMontage(this.montage);
    this.flush(index);
    return true;
  }

  toGuest(index: number) {
    const guest = this.guests[index]!;
    const message = guest.inbox.shift();
    if (!message) return false;
    guest.shown = guest.side.receive(message.events, message.ack === index, guest.shown);
    this.send(index);
    return true;
  }

  settle() {
    for (let busy = true; busy;) {
      busy = false;
      this.guests.forEach((_, i) => { busy = this.toOwner(i) || busy; });
      this.guests.forEach((_, i) => { busy = this.toGuest(i) || busy; });
    }
  }
}

describe('two edits of the program made at the same time', () => {
  const both = (text: string, a: Parameters<typeof moveEdit>[0], b: Parameters<typeof moveEdit>[0]) => [
    applyCodeEdit(applyCodeEdit(text, b), moveEdit(a, b)),
    applyCodeEdit(applyCodeEdit(text, a), moveEdit(b, a, true)),
  ];

  it('gives the same text in either order, and keeps what both typed', () => {
    expect(both('abcdef', { o: 1, d: 0, s: 'X' }, { o: 4, d: 0, s: 'Y' })).toEqual(['aXbcdYef', 'aXbcdYef']);
    expect(both('abcdef', { o: 3, d: 0, s: 'X' }, { o: 3, d: 0, s: 'Y' })).toEqual(['abcYXdef', 'abcYXdef']);
    expect(both('abcdef', { o: 1, d: 3, s: '' }, { o: 2, d: 3, s: '' })).toEqual(['af', 'af']);
  });
});

describe('a montage changed by several people', () => {
  it('shows a guest their own change at once, then the owner has it', () => {
    const net = new Net(start(), 2);
    net.guestDoes(0, (m) => { m.parts.push(part('g0', 5)); });
    expect(net.guests[0]!.shown.parts).toHaveLength(3);
    net.settle();
    expect(net.montage.parts.map(p => p.id)).toEqual(['uno', 'a', 'g0']);
    expect(net.guests[1]!.shown).toEqual(net.montage);
  });

  it('keeps what a guest types while another change is on its way', () => {
    const net = new Net(start('ab'), 1);
    net.guestDoes(0, (m) => { m.code.text = 'ab1'; });
    net.guestDoes(0, (m) => { m.code.text = 'ab12'; });
    net.ownerDoes((m) => { m.code.text = `//\n${m.code.text}`; });
    net.toGuest(0);
    expect(net.guests[0]!.shown.code.text).toBe('//\nab12');
    net.settle();
    expect(net.montage.code.text).toBe('//\nab12');
  });

  it('does not remove a component a guest did not know about', () => {
    const net = new Net(start(), 1);
    net.guestDoes(0, (m) => { m.parts.reverse(); m.parts[0]!.x = 9; });
    net.ownerDoes((m) => { m.parts.push(part('new')); });
    net.settle();
    expect(net.montage.parts.map(p => p.id).sort()).toEqual(['a', 'new', 'uno']);
    expect(net.montage.parts.find(p => p.id === 'a')!.x).toBe(9);
  });

  it('drops a wire to a component deleted meanwhile', () => {
    const net = new Net(start(), 1);
    net.guestDoes(0, (m) => { m.wires.push({ id: 'w', from: 'uno:13', to: 'a:A', color: 'red', bends: [] }); });
    net.ownerDoes((m) => { m.parts = m.parts.filter(p => p.id !== 'a'); });
    net.settle();
    expect(net.montage.wires).toEqual([]);
    expect(net.guests[0]!.shown).toEqual(net.montage);
  });

  it('ends the same for everyone, whatever the order messages arrive in', () => {
    let seed = 7;
    const random = (max: number) => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return Math.floor(seed / 2147483648 * max);
    };
    for (let round = 0; round < 60; round++) {
      const net = new Net(start('int led = 13;\nvoid loop() {}\n'), 3);
      let made = 0;
      const change = (m: ArduinoMontage) => {
        const kind = random(5);
        if (kind === 0) m.parts.push(part(`n${round}_${made++}`, random(50)));
        else if (kind === 1) m.parts[random(m.parts.length)]!.x = random(50);
        else if (kind === 2 && m.parts.length > 2) m.parts.splice(1 + random(m.parts.length - 1), 1);
        else {
          const o = random(m.code.text.length + 1);
          m.code.text = applyCodeEdit(m.code.text, { o, d: Math.min(random(4), m.code.text.length - o), s: 'xyz'.slice(random(4)) });
        }
      };
      for (let i = 0; i < 80; i++) {
        const who = random(3);
        [() => net.ownerDoes(change), () => net.guestDoes(who, change), () => net.toOwner(who), () => net.toGuest(who)][random(4)]!();
      }
      net.settle();
      for (const guest of net.guests) {
        expect(guest.shown).toEqual(net.montage);
        expect(guest.side.waiting).toBe(false);
      }
    }
  });
});
