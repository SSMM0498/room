/* eslint-disable @typescript-eslint/no-explicit-any -- untrusted JSON is validated field by field */
import type { PublicUser, Workshop } from '#shared/types/school';
import {
  type FromServer as Message, HOST_GRACE_MS, type LiveKinds, type LiveMessage, type LivePerson, type LiveRoomView,
  MAX_CONTROL, MAX_GUEST_BYTES, MAX_HOST_BYTES, MAX_MESSAGE_CHARS, MAX_PEOPLE, SILENCE_MS, VOICE_BYTES,
} from '../../app/lib/arduino/live/protocol';
import { BENCHES, type LiveBench } from './live-bench';

/** The room passes on what its bench has checked, without knowing what it is. */
type FromServer = Message<LiveKinds>;

/**
 * The room of a live: who is there, and who may do what. It holds the workshop
 * as the instructor's browser last described it, for those who join, and passes
 * on what each one sends once it is checked. It knows nothing of the network:
 * a connection is an object with `send` and `close`. What is specific to a
 * workshop (Arduino or 3D) is in its bench (live-bench.ts).
 */

export interface LiveConnection {
  user: PublicUser | null;
  send: (data: string | Uint8Array) => void;
  close: () => void;
}

export interface LiveRoomOptions {
  id: string;
  title: string;
  author: PublicUser;
  /** Where it takes place; the Arduino workshop when it is not said. */
  workshop?: Workshop;
  /** The workshop is on: called once, when the instructor's browser has sent it. */
  onOpen?: () => void;
  onEnd?: (reason: 'finished' | 'stopped', peak: number) => void;
  now?: () => number;
}

type EndReason = Extract<FromServer, { m: 'end' }>['reason'];

/** The workshop kept for those who join. A real one, blocks and serial monitor included, stays well under. */
const MAX_STATE_CHARS = 1_500_000;
/** The workshop is measured again each time this much has been added to it. */
const MEASURE_EVERY_CHARS = 250_000;
/** What someone may send at once, and then every second: whole programs and blocks fit in it. */
const BURST_CHARS = 8_000_000;
const CHARS_PER_SECOND = 1_000_000;
/** A visitor's browser sends nothing. */
const MAX_VISITOR_CHARS = 1000;
const KEPT_MESSAGES = 200;
const SAY_INTERVAL_MS = 1500;
/** Messages a learner may send in a second: their pointer alone takes twenty. */
const GUEST_PER_SECOND = 80;
/** The instructor's browser groups its events, and sends 25 packets of voice a second. */
const HOST_PER_SECOND = 300;
/** Colours of the pointers. */
const COLOURS = 6;

interface Member extends LivePerson {
  connection: LiveConnection | null;
  /** The buttons of the simulation they hold down. */
  held: Set<string>;
  /** They lost the connection with control: they find it again if they are back by then. */
  controlUntil: number;
}

const PING = '{"m":"ping"}';

/** A change of the workshop: whoever sent it waits for an answer. */
const isStep = (op: any): boolean => op?.k === 'step';

/** Keeps which buttons someone holds down in a workshop that is not theirs. */
function hold(held: Set<string>, op: object): void {
  const { k, id, down } = op as { k?: string; id?: string; down?: boolean };
  if (k !== 'press' || !id) return;
  if (!down) held.delete(id);
  else if (held.size < 50) held.add(id);
}

export class LiveRoom {
  readonly id: string;
  readonly title: string;
  readonly author: PublicUser;
  readonly workshop: Workshop;
  readonly startedAt: number;
  ended = false;
  peak = 0;

  private readonly options: LiveRoomOptions;
  private readonly now: () => number;
  private host: LiveConnection | null = null;
  private readonly bench: LiveBench;
  private stage: object | null = null;
  /** Characters received since the stage was last measured. */
  private unmeasured = 0;
  private opened = false;
  private paused = false;
  private readonly members = new Map<string, Member>();
  private readonly visitors = new Set<LiveConnection>();
  private readonly expelled = new Set<string>();
  private messages: LiveMessage[] = [];
  private messageCount = 0;
  private sharing: string | null = null;
  private asked: string | null = null;
  private colours = 0;
  private grace: ReturnType<typeof setTimeout> | null = null;
  private roomTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly watchdog: ReturnType<typeof setInterval>;
  /** The buttons the instructor holds down in the montage a learner shares. */
  private readonly hostHeld = new Set<string>();
  private readonly heardAt = new WeakMap<LiveConnection, number>();
  private readonly rates = new WeakMap<LiveConnection, { second: number; count: number; saidAt: number; room: number; at: number }>();

  constructor(options: LiveRoomOptions) {
    this.options = options;
    this.now = options.now ?? Date.now;
    this.id = options.id;
    this.title = options.title;
    this.author = options.author;
    this.workshop = options.workshop ?? 'arduino';
    this.bench = BENCHES[this.workshop];
    this.startedAt = this.now();
    // The instructor's browser has as long to arrive as it has to come back.
    this.waitForHost();
    this.watchdog = setInterval(() => this.closeSilent(), SILENCE_MS / 3);
    (this.watchdog as { unref?: () => void }).unref?.();
  }

  get isOpen(): boolean {
    return this.opened && !this.ended;
  }

  isHost(connection: LiveConnection): boolean {
    return connection === this.host;
  }

  get viewers(): number {
    return this.visitors.size + [...this.members.values()].filter(member => member.connection).length;
  }

  // ------------------------------------------------------------ Coming and going

  join(connection: LiveConnection, asHost = false): void {
    if (this.ended) return this.dismiss(connection, 'finished');
    const user = connection.user;
    if (asHost && user?.id === this.author.id) {
      if (this.host) this.dismiss(this.host, 'replaced');
      this.host = connection;
      this.heard(connection);
      if (this.grace) clearTimeout(this.grace);
      this.grace = null;
      this.hello(connection, true);
      this.roomChanged();
      return;
    }
    if (user && this.expelled.has(user.id)) return this.dismiss(connection, 'expelled');
    const known = user ? this.members.get(user.id) : undefined;
    if (!known?.connection && this.viewers >= MAX_PEOPLE) {
      this.send(connection, { m: 'error', code: 'full' });
      connection.close();
      return;
    }
    if (!user) {
      this.visitors.add(connection);
    } else if (known) {
      // One browser per account: two would send the same person's changes twice.
      const before = known.connection;
      known.connection = connection;
      known.user = user;
      if (before) {
        this.release(known);
        this.dismiss(before, 'replaced');
      } else if (known.control && (this.now() > known.controlUntil || this.inControl() >= MAX_CONTROL)) {
        known.control = false;
      }
    } else {
      this.members.set(user.id, { id: user.id, user, hand: false, control: false, small: false, n: 0, connection, held: new Set(), controlUntil: 0 });
    }
    this.heard(connection);
    this.peak = Math.max(this.peak, this.viewers);
    this.hello(connection, false);
    this.roomChanged();
  }

  leave(connection: LiveConnection): void {
    if (connection === this.host) {
      this.host = null;
      if (!this.ended) {
        if (this.sharing || this.asked) this.stopSharing();
        this.waitForHost();
      }
    } else if (!this.visitors.delete(connection)) {
      const member = connection.user && this.members.get(connection.user.id);
      if (!member || member.connection !== connection) return;
      const { control } = member;
      member.hand = false;
      this.release(member);
      member.connection = null;
      // A short cut must not cost them the work in progress.
      member.control = control;
      member.controlUntil = this.now() + HOST_GRACE_MS;
    }
    if (!this.ended) this.roomChanged();
  }

  /** Their account may not be here any more. */
  suspend(userId: string): void {
    const member = this.members.get(userId);
    if (this.ended || !member) return;
    this.expelled.add(userId);
    this.members.delete(userId);
    this.release(member);
    if (member.connection) this.dismiss(member.connection, 'suspended');
    this.roomChanged(true);
  }

  end(reason: 'finished' | 'stopped'): void {
    if (this.ended) return;
    this.ended = true;
    clearInterval(this.watchdog);
    if (this.grace) clearTimeout(this.grace);
    if (this.roomTimer) clearTimeout(this.roomTimer);
    for (const connection of this.everyone()) this.dismiss(connection, reason);
    this.host = null;
    this.visitors.clear();
    this.members.clear();
    this.options.onEnd?.(reason, this.peak);
  }

  // ------------------------------------------------------------------- Messages

  receive(connection: LiveConnection, data: string | Uint8Array): void {
    if (this.ended) return;
    this.heard(connection);
    const isHost = connection === this.host;
    const size = typeof data === 'string' ? data.length : data.byteLength;
    if (!isHost && !connection.user) {
      // A visitor without an account only watches.
      if (size > MAX_VISITOR_CHARS || !this.withinRate(connection, size, GUEST_PER_SECOND)) return connection.close();
      if (data === PING) this.send(connection, { m: 'pong' });
      return;
    }
    // Counted before it is read: reading is what costs.
    if (!this.withinRate(connection, size, isHost ? HOST_PER_SECOND : GUEST_PER_SECOND)) return;
    if (data === PING) return this.send(connection, { m: 'pong' });
    if (typeof data !== 'string') {
      if (isHost && !this.paused && data.byteLength === VOICE_BYTES) this.toViewers(data);
      return;
    }
    if (size > (isHost ? MAX_HOST_BYTES : MAX_GUEST_BYTES)) return;
    let message: any;
    try {
      message = JSON.parse(data);
    } catch {
      return;
    }
    if (!message || typeof message !== 'object') return;
    if (isHost) return this.fromHost(message, size);
    const member = connection.user && this.members.get(connection.user.id);
    if (!member || member.connection !== connection) return;
    this.fromMember(member, connection, message);
  }

  private fromHost(message: any, size: number): void {
    switch (message.m) {
      case 'open': {
        const stage = this.bench.checkStage(message.stage);
        if (!stage) return this.refuse(this.host, 'open');
        if (!this.keeps(stage)) return this.end('finished');
        this.stage = stage;
        this.toViewers({ m: 'open', stage });
        // What was let go of while the instructor was away never reached them.
        for (const member of this.members.values()) this.letGo(member);
        if (!this.opened) {
          this.opened = true;
          this.options.onOpen?.();
        }
        this.roomChanged();
        break;
      }
      case 'ev': {
        if (!this.stage) return;
        // Without these events what follows would apply to another workshop: it is asked for whole.
        if (!this.bench.checkEvents(message.events)) return this.refuse(this.host, 'ev');
        const { events } = message;
        try {
          if (!this.bench.apply(this.stage, events)) return this.end('finished');
        } catch {
          return this.refuse(this.host, 'ev');
        }
        this.unmeasured += size;
        if (this.unmeasured > MEASURE_EVERY_CHARS && !this.keeps(this.stage)) return this.end('finished');
        this.toViewers({ m: 'ev', events, ...(typeof message.ack === 'string' ? { ack: message.ack } : {}) });
        break;
      }
      case 'prog': {
        const program = this.bench.checkProgram(message.id, message.program);
        if (!this.stage || !program) return;
        this.bench.addProgram(this.stage, message.id, program);
        this.toViewers({ m: 'prog', id: message.id, program });
        break;
      }
      case 'slide': {
        const slide = this.bench.checkSlide(message.slide);
        if (!this.stage || !slide) return;
        this.bench.addSlide(this.stage, slide);
        this.toViewers({ m: 'slide', slide });
        break;
      }
      case 'op': {
        const op = this.bench.checkOp(message.op);
        const target = this.sharing && this.members.get(this.sharing);
        if (!op) return isStep(message.op) ? this.refuse(this.host, 'op') : undefined;
        if (!target) return;
        hold(this.hostHeld, op);
        this.send(target.connection, { m: 'op', from: this.author.id, op });
        break;
      }
      case 'say':
        this.say(this.author, true, message.text);
        break;
      case 'unsay':
        this.messages = this.messages.filter(known => known.id !== message.id);
        this.toAll({ m: 'unsay', id: String(message.id) });
        break;
      case 'control': {
        const member = this.members.get(message.to);
        if (!member?.connection) return;
        if (message.on === true) {
          if (member.control || member.small || this.sharing === member.id) return;
          if (this.inControl() >= MAX_CONTROL) {
            this.send(this.host, { m: 'error', code: 'full' });
            return;
          }
          this.takesPart(member);
          member.control = true;
          member.hand = false;
        } else {
          this.letGo(member);
          member.control = false;
        }
        this.roomChanged(true);
        break;
      }
      case 'ask-share': {
        const member = this.members.get(message.to);
        if (!member?.connection || member.small || this.sharing) return;
        this.asked = member.id;
        this.roomChanged(true);
        break;
      }
      case 'share-stop':
        this.stopSharing();
        break;
      case 'expel': {
        const member = this.members.get(message.to);
        if (!member) return;
        this.expelled.add(member.id);
        this.members.delete(member.id);
        this.release(member);
        for (const sent of this.messages.filter(known => known.from.id === member.id)) this.toAll({ m: 'unsay', id: sent.id });
        this.messages = this.messages.filter(known => known.from.id !== member.id);
        if (member.connection) this.dismiss(member.connection, 'expelled');
        this.roomChanged(true);
        break;
      }
      case 'pause':
        this.paused = message.on === true;
        this.roomChanged(true);
        break;
      default:
        break;
    }
  }

  private fromMember(member: Member, connection: LiveConnection, message: any): void {
    const sharing = this.sharing === member.id;
    switch (message.m) {
      case 'op': {
        const op = this.bench.checkOp(message.op);
        // While a learner's montage is shown, the instructor's waits: nobody changes it.
        if (!op) return isStep(message.op) ? this.refuse(connection, 'op') : undefined;
        if (!member.control || this.sharing) return;
        hold(member.held, op);
        this.send(this.host, { m: 'op', from: member.id, op });
        break;
      }
      case 'touch': {
        const touch = this.bench.checkTouch(message.touch);
        if (touch && (member.control || sharing)) this.send(this.host, { m: 'touch', from: member.id, name: member.user.username, n: member.n, touch });
        break;
      }
      case 'ev':
        if (!sharing) return;
        if (!this.bench.checkEvents(message.events)) this.refuse(connection, 'ev');
        else {
          this.send(this.host, { m: 'share-ev', events: message.events, ...(typeof message.ack === 'string' ? { ack: message.ack } : {}) });
        }
        break;
      case 'prog': {
        const program = this.bench.checkProgram(message.id, message.program);
        if (sharing && program) this.send(this.host, { m: 'share-prog', id: message.id, program });
        break;
      }
      case 'share': {
        const stage = this.bench.checkStage(message.stage);
        if (!this.host || (this.asked !== member.id && !sharing)) return;
        if (!stage) {
          this.refuse(connection, 'share');
          return this.stopSharing();
        }
        this.letGo(member);
        this.asked = null;
        this.sharing = member.id;
        member.control = false;
        member.hand = false;
        this.takesPart(member);
        this.send(this.host, { m: 'share', from: member.id, stage });
        this.roomChanged(true);
        break;
      }
      case 'share-no':
        if (this.asked !== member.id) return;
        this.asked = null;
        this.roomChanged(true);
        break;
      case 'share-stop':
        if (sharing) this.stopSharing();
        break;
      case 'say': {
        const rate = this.rates.get(connection)!;
        if (this.now() - rate.saidAt < SAY_INTERVAL_MS) return this.send(connection, { m: 'error', code: 'too-fast' });
        if (this.say(member.user, false, message.text)) rate.saidAt = this.now();
        break;
      }
      case 'small':
        if (member.small === (message.on === true)) return;
        member.small = message.on === true;
        // There is nothing to change the workshop with on such a screen.
        if (member.small) this.release(member);
        this.roomChanged(true);
        break;
      case 'hand':
        member.hand = message.up === true && !member.control;
        this.roomChanged(true);
        break;
      default:
        break;
    }
  }

  // ------------------------------------------------------------------- Internal

  private takesPart(member: Member): void {
    if (member.n === 0) member.n = 1 + (this.colours++ % COLOURS);
  }

  private inControl(): number {
    return [...this.members.values()].filter(member => member.control && member.connection).length;
  }

  /** Lets go of the buttons they hold down: their own browser no longer can. */
  private letGo(member: Member): void {
    for (const id of member.held) this.send(this.host, { m: 'op', from: member.id, op: { k: 'press', id, down: false } });
    member.held.clear();
  }

  private refuse(connection: LiveConnection | null, what: 'open' | 'share' | 'op' | 'ev'): void {
    this.send(connection, { m: 'error', code: 'refused', what });
  }

  private heard(connection: LiveConnection): void {
    this.heardAt.set(connection, this.now());
  }

  /** A network that died without a word leaves its connection open. */
  private closeSilent(): void {
    for (const connection of this.everyone()) {
      if (this.now() - (this.heardAt.get(connection) ?? 0) <= SILENCE_MS) continue;
      this.leave(connection);
      connection.close();
    }
  }

  /** They no longer take part: gone, expelled, or here from another browser. */
  private release(member: Member): void {
    this.letGo(member);
    member.control = false;
    if (this.sharing === member.id || this.asked === member.id) this.stopSharing();
  }

  private stopSharing(): void {
    if (!this.sharing && !this.asked) return;
    const sharer = this.sharing && this.members.get(this.sharing);
    if (sharer) for (const id of this.hostHeld) this.send(sharer.connection, { m: 'op', from: this.author.id, op: { k: 'press', id, down: false } });
    this.hostHeld.clear();
    this.sharing = null;
    this.asked = null;
    this.roomChanged(true);
  }

  private waitForHost(): void {
    if (this.grace) clearTimeout(this.grace);
    this.grace = setTimeout(() => this.end('finished'), HOST_GRACE_MS);
    // It must not keep the server from stopping.
    (this.grace as { unref?: () => void }).unref?.();
  }

  private say(from: PublicUser, host: boolean, text: unknown): boolean {
    const clean = typeof text === 'string' ? text.trim().slice(0, MAX_MESSAGE_CHARS) : '';
    if (!clean) return false;
    const message: LiveMessage = { id: String(++this.messageCount), from, host, text: clean, at: this.now() };
    this.messages.push(message);
    if (this.messages.length > KEPT_MESSAGES) this.messages.shift();
    this.toAll({ m: 'say', message });
    return true;
  }

  /** Whether the workshop is still of a size that can be kept and sent to each person who joins. */
  private keeps(stage: object): boolean {
    this.unmeasured = 0;
    return this.bench.size(stage) <= MAX_STATE_CHARS;
  }

  private withinRate(connection: LiveConnection, size: number, perSecond: number): boolean {
    const now = this.now();
    const second = Math.floor(now / 1000);
    const rate = this.rates.get(connection) ?? { second, count: 0, saidAt: -Infinity, room: BURST_CHARS, at: now };
    rate.room = Math.min(BURST_CHARS, rate.room + (now - rate.at) * CHARS_PER_SECOND / 1000) - size;
    rate.at = now;
    if (rate.second !== second) {
      rate.second = second;
      rate.count = 0;
    }
    rate.count++;
    this.rates.set(connection, rate);
    if (rate.count <= perSecond && rate.room >= 0) return true;
    // Something lost would leave the two sides different: start this connection again.
    connection.close();
    return false;
  }

  view(): LiveRoomView {
    return {
      people: [...this.members.values()].filter(member => member.connection).map(({ connection: _connection, held: _held, controlUntil: _until, ...person }) => person),
      viewers: this.viewers,
      sharing: this.sharing,
      asked: this.asked,
      paused: this.paused,
      hostAway: this.host === null,
    };
  }

  /** Tells everyone, at most twice a second for comings and goings, at once for the rest. */
  private roomChanged(now = false): void {
    if (this.ended) return;
    if (now) {
      if (this.roomTimer) clearTimeout(this.roomTimer);
      this.roomTimer = null;
      this.toAll({ m: 'room', room: this.view() });
      return;
    }
    this.roomTimer ??= setTimeout(() => {
      this.roomTimer = null;
      this.toAll({ m: 'room', room: this.view() });
    }, 500);
  }

  private hello(connection: LiveConnection, host: boolean): void {
    this.send(connection, {
      m: 'hello', you: connection.user?.id ?? null, host, title: this.title, author: this.author,
      messages: this.messages, room: this.view(), stage: host ? null : this.stage,
    });
  }

  private dismiss(connection: LiveConnection, reason: EndReason): void {
    this.send(connection, { m: 'end', reason });
    connection.close();
  }

  private send(connection: LiveConnection | null | undefined, message: FromServer): void {
    connection?.send(JSON.stringify(message));
  }

  private viewerConnections(): LiveConnection[] {
    return [...this.visitors, ...[...this.members.values()].flatMap(member => member.connection ?? [])];
  }

  private everyone(): LiveConnection[] {
    return this.host ? [this.host, ...this.viewerConnections()] : this.viewerConnections();
  }

  private toViewers(message: FromServer | Uint8Array): void {
    const data = message instanceof Uint8Array ? message : JSON.stringify(message);
    for (const connection of this.viewerConnections()) connection.send(data);
  }

  private toAll(message: FromServer): void {
    const data = JSON.stringify(message);
    for (const connection of this.everyone()) connection.send(data);
  }
}
