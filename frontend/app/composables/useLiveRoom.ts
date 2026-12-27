import type { FromServer, LiveKinds, LiveMessage, LiveRoomView, ToServer } from '~/lib/arduino/live/protocol';
import { HOST_GRACE_MS, MAX_MESSAGE_CHARS } from '~/lib/arduino/live/protocol';
import { sendVoice, VoiceListener } from '~/lib/arduino/live/voice';
import type { PublicUser, Workshop } from '#shared/types/school';
import { getApiErrorMessage } from '~/utils/api-error';

/** What a learner does in a live: see `useArduinoLive`. */
export type LiveStance = 'follow' | 'control' | 'try' | 'share';

type Hello<K extends LiveKinds> = Extract<FromServer<K>, { m: 'hello' }>;

export interface LiveRoomOptions<K extends LiveKinds> {
  workshop: Workshop;
  locale: () => 'fr' | 'en';
  notify: (title: string, description?: string, color?: 'success' | 'error' | 'warning') => void;
  /** Connected, for the first time or again. */
  onHello: (message: Hello<K>) => void;
  /** Every other message about the workshop. */
  onMessage: (message: FromServer<K>) => void;
  onRoom: (room: LiveRoomView) => void;
  /** The room could not take what was sent. */
  onRefused: (what: 'open' | 'share' | 'op') => void;
  /** Some events did not reach the others: the whole workshop has to be sent again. */
  onMissed: () => void;
  /** The screen is too small to change the workshop. */
  small: () => boolean;
  /** The live is over for this browser. */
  onOver: (role: 'host' | 'guest') => void;
}

const FLUSH_MS = 40;
/** How long a lost connection is tried again: longer than the room waits for its instructor; a learner may come back while the live lasts. */
const GIVE_UP_MS = { host: HOST_GRACE_MS + 30_000, guest: 300_000 };
const MAX_RETRY_MS = 4000;
/** The room is asked for an answer this often; without one in time, the network is dead even if nothing closed. */
const BEAT_MS = 5000;
const ANSWER_MS = 10_000;
/** The room takes a question every second and a half. */
const SAY_EVERY_MS = 1700;
const MAX_WAITING = { host: 300, guest: 10 };

/**
 * The part of a live that does not depend on the workshop: the connection to
 * the room, the people and their questions, the voice, and the events on their
 * way. `useArduinoLive` and `useDesignLive` add what each workshop shows.
 */
export function useLiveRoom<K extends LiveKinds>(o: LiveRoomOptions<K>) {
  const say = (french: string, english: string) => (o.locale() === 'fr' ? french : english);

  const role = ref<'host' | 'guest' | null>(null);
  const liveId = ref<string | null>(null);
  const title = ref('');
  const author = shallowRef<PublicUser | null>(null);
  const me = ref<string | null>(null);
  const messages = ref<LiveMessage[]>([]);
  const room = shallowRef<LiveRoomView | null>(null);
  const connected = ref(false);
  /** The browser waits for a click before it plays the voice. */
  const soundBlocked = ref(false);

  // ------------------------------------------------------------- Connection

  let socket: WebSocket | null = null;
  let retries = 0;
  let lostAt: number | null = null;
  let openedAt = 0;
  let heardAt = 0;
  let askedAt = 0;
  let beat: ReturnType<typeof setInterval> | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let closing = false;
  /** Grows with each attempt to connect, so that an abandoned one stops. */
  let attempt = 0;
  /** Where the lives are, when it is not the host of the pages. */
  const liveOrigin = String(useRuntimeConfig().public.LIVE_ORIGIN || '');

  function retry() {
    if (closing || !role.value) return;
    lostAt ??= performance.now();
    if (performance.now() - lostAt > GIVE_UP_MS[role.value]) return over('lost');
    retryTimer = setTimeout(connect, Math.min(MAX_RETRY_MS, 500 * 2 ** retries++));
  }

  /** The connection is gone, whether the browser said so or not. */
  function dropped() {
    const dead = socket;
    socket = null;
    dead?.close();
    const was = connected.value;
    connected.value = false;
    // The instructor would go on talking to nobody. A learner reads it under the workshop.
    if (was && role.value === 'host' && !closing) {
      o.notify(say('Connexion au live perdue', 'Connection to the live lost'), say('On essaie de la rétablir. Votre enregistrement continue.', 'Trying to get it back. Your recording goes on.'), 'warning');
    }
    retry();
  }

  function checkBeat() {
    if (!socket) return;
    const now = performance.now();
    if (!connected.value) {
      if (now - openedAt > ANSWER_MS) dropped();
    } else if (askedAt > heardAt) {
      if (now - askedAt > ANSWER_MS) dropped();
    } else {
      askedAt = now;
      send({ m: 'ping' });
    }
  }

  async function connect() {
    const id = liveId.value;
    if (!id) return;
    const mine = ++attempt;
    const url = new URL(`/api/live/${encodeURIComponent(id)}/socket`, liveOrigin || window.location.href);
    if (role.value === 'host') url.searchParams.set('host', '1');
    if (liveOrigin) {
      // The session cookie is not sent to that host: a ticket stands for it.
      const answer = await $fetch<{ ticket: string | null }>(`/api/live/${encodeURIComponent(id)}/ticket`, { method: 'POST' }).catch(() => null);
      if (mine !== attempt || closing) return;
      if (!answer) return retry();
      if (answer.ticket) url.searchParams.set('ticket', answer.ticket);
    }
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    const opened = new WebSocket(url);
    socket = opened;
    openedAt = performance.now();
    opened.binaryType = 'arraybuffer';
    opened.onmessage = (event: MessageEvent<string | ArrayBuffer>) => {
      if (socket !== opened) return;
      heardAt = performance.now();
      if (typeof event.data === 'string') receive(JSON.parse(event.data) as FromServer<K>);
      else listener?.receive(new Uint8Array(event.data));
    };
    opened.onclose = () => {
      if (socket === opened) dropped();
    };
  }

  function send(message: ToServer<K>) {
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
  }

  /** Enters the room of a live, as its instructor or to follow it. */
  function enter(id: string, as: 'host' | 'guest') {
    role.value = as;
    liveId.value = id;
    closing = false;
    retries = 0;
    lostAt = null;
    beat ??= setInterval(checkBeat, BEAT_MS);
    void connect();
  }

  function disconnect() {
    closing = true;
    attempt++;
    if (retryTimer) clearTimeout(retryTimer);
    retryTimer = null;
    if (beat) clearInterval(beat);
    beat = null;
    socket?.close();
    socket = null;
    connected.value = false;
  }

  function receive(message: FromServer<K>) {
    switch (message.m) {
      case 'hello':
        if (lostAt !== null && role.value === 'host' && message.host) o.notify(say('Connexion au live rétablie', 'Connection to the live is back'));
        retries = 0;
        lostAt = null;
        connected.value = true;
        title.value = message.title;
        author.value = message.author;
        me.value = message.you;
        askAgain(message.messages);
        messages.value = message.messages;
        if (!message.host && message.you) send({ m: 'small', on: o.small() });
        o.onHello(message as Hello<K>);
        roomIs(message.room);
        break;
      case 'room':
        roomIs(message.room);
        break;
      case 'say':
        messages.value = [...messages.value.slice(-199), message.message];
        if (message.message.from.id === me.value) arrived(message.message.text);
        break;
      case 'unsay':
        messages.value = messages.value.filter(known => known.id !== message.id);
        break;
      case 'error':
        if (message.code === 'too-fast') asking = false;
        else if (message.code === 'refused' && message.what === 'ev') missed();
        else if (message.code === 'refused' && message.what !== 'ev') o.onRefused(message.what);
        else if (message.code === 'full' && role.value === 'host') o.notify(say('Trois personnes ont déjà la main', 'Three people already have control'), undefined, 'warning');
        else if (message.code === 'full') over('full');
        break;
      case 'end':
        over(message.reason);
        break;
      default:
        o.onMessage(message);
    }
  }

  // -------------------------------------------------------------- Questions

  /** Questions written and not yet seen in the room: sent one by one, and again after a lost connection. */
  const waiting = ref<string[]>([]);
  let asking = false;
  let askTimer: ReturnType<typeof setTimeout> | null = null;

  function ask(text: string) {
    const clean = text.trim().slice(0, MAX_MESSAGE_CHARS).trim();
    if (!clean || waiting.value.length >= MAX_WAITING[role.value ?? 'guest']) return;
    waiting.value = [...waiting.value, clean];
    askNext();
  }

  function askNext() {
    const [next] = waiting.value;
    if (askTimer || !next || !connected.value) return;
    if (!asking) {
      asking = true;
      send({ m: 'say', text: next });
    }
    // By then it has arrived, or was refused for coming too fast.
    askTimer = setTimeout(() => {
      askTimer = null;
      askNext();
    }, SAY_EVERY_MS);
  }

  function arrived(text: string) {
    if (waiting.value[0] !== text) return;
    waiting.value = waiting.value.slice(1);
    asking = false;
    // Only learners are slowed down: the instructor's next message leaves at once.
    if (role.value !== 'host') return;
    if (askTimer) clearTimeout(askTimer);
    askTimer = null;
    askNext();
  }

  /** Connected again: the question on its way may have arrived, its echo being lost. */
  function askAgain(list: LiveMessage[]) {
    const known = new Set(messages.value.map(message => message.id));
    const [next] = waiting.value;
    if (asking && next && list.some(message => message.from.id === me.value && message.text === next && !known.has(message.id))) arrived(next);
    asking = false;
    void nextTick(askNext);
  }

  function roomIs(next: LiveRoomView) {
    room.value = next;
    o.onRoom(next);
  }

  function over(reason: Extract<FromServer, { m: 'end' }>['reason'] | 'lost' | 'full') {
    if (!role.value) return;
    const wasHost = role.value === 'host';
    const texts: Record<typeof reason, [string, string]> = {
      finished: ['Le live est terminé', 'The live is over'],
      stopped: ['Le live a été arrêté par l’administration', 'The live was stopped by the administration'],
      expelled: ['L’instructeur vous a retiré du live', 'The instructor removed you from the live'],
      suspended: ['Votre compte est suspendu', 'Your account is suspended'],
      replaced: ['Vous suivez ce live dans une autre fenêtre', 'You are in this live in another window'],
      lost: ['Connexion au live perdue', 'Connection to the live lost'],
      full: ['Ce live est complet', 'This live is full'],
    };
    o.notify(say(...texts[reason]), wasHost ? say('Votre enregistrement est gardé.', 'Your recording is kept.') : undefined, reason === 'finished' ? 'success' : 'warning');
    o.onOver(role.value);
  }

  /** Opens a live, whose workshop is already being recorded, and enters its room. `planned`: the one announced before. */
  async function open(name: string, stream: MediaStream | null, speaking: () => boolean, planned?: string) {
    const { id } = await $fetch<{ id: string }>('/api/live', { method: 'POST', body: { title: name, workshop: o.workshop, planned } });
    title.value = name;
    enter(id, 'host');
    if (!stream) return;
    stopVoice = await sendVoice(stream, speaking, (packet) => {
      if (socket?.readyState === WebSocket.OPEN && socket.bufferedAmount < 100_000) socket.send(packet);
    }).catch((error) => {
      console.error('[Live] No voice', error);
      o.notify(say('Votre voix n’est pas diffusée', 'Your voice is not broadcast'), say('Elle reste enregistrée pour la rediffusion.', 'It is still recorded for the replay.'), 'warning');
      return null;
    });
  }

  function couldNotStart(error: unknown) {
    console.error('[Live] Could not start', error);
    o.notify(say('Le live n’a pas démarré', 'The live did not start'), getApiErrorMessage(error, say('Votre atelier continue d’être enregistré.', 'Your workshop is still being recorded.')), 'error');
  }

  /** The instructor's recording ended: so does the live. */
  function endAsHost() {
    const id = liveId.value;
    silence();
    disconnect();
    reset();
    if (id) void $fetch(`/api/live/${id}/end`, { method: 'POST' }).catch(() => { /* over already */ });
  }

  // ------------------------------------------------------------------ Voice

  let stopVoice: (() => void) | null = null;
  let listener: VoiceListener | null = null;

  function listen() {
    listener = new VoiceListener((blocked) => { soundBlocked.value = blocked; });
  }

  function silence() {
    stopVoice?.();
    stopVoice = null;
    listener?.dispose();
    listener = null;
  }

  // ----------------------------------------------------- Events on their way

  let batch: K['event'][] = [];
  let flushTimer: ReturnType<typeof setTimeout> | null = null;

  /** Sends what waits. `ack`: it answers the step of this person, even when nothing changed. */
  function flush(ack?: string) {
    if (flushTimer) clearTimeout(flushTimer);
    flushTimer = null;
    if (batch.length === 0 && ack === undefined) return;
    send({ m: 'ev', events: batch, ...(ack === undefined ? {} : { ack }) });
    batch = [];
  }

  function queue(event: K['event']) {
    batch.push(event);
    flushTimer ??= setTimeout(() => flush(), FLUSH_MS);
  }

  let missedTimer: ReturnType<typeof setTimeout> | null = null;

  /** Once a second at most: the screen of those who follow is drawn again each time. */
  function missed() {
    if (missedTimer) return;
    console.error('[Live] The room refused some events: the workshop is sent again');
    missedTimer = setTimeout(() => {
      missedTimer = null;
      if (role.value && connected.value) o.onMissed();
    }, 1000);
  }

  /** Forgets what waits: a whole state that already holds it is sent instead. */
  function dropQueue() {
    if (flushTimer) clearTimeout(flushTimer);
    flushTimer = null;
    batch = [];
  }

  function reset() {
    role.value = null;
    liveId.value = null;
    room.value = null;
    messages.value = [];
    waiting.value = [];
    asking = false;
    if (askTimer) clearTimeout(askTimer);
    askTimer = null;
    me.value = null;
    soundBlocked.value = false;
    dropQueue();
  }

  watch(o.small, on => { if (role.value === 'guest' && me.value) send({ m: 'small', on }); });

  return {
    role, liveId, waiting, title, author, me, messages, room, connected, soundBlocked,
    text: say, send, enter, open, couldNotStart, endAsHost, disconnect, listen, silence, flush, queue, dropQueue, reset,
    /** What the page calls directly. */
    actions: {
      say: ask,
      unsay: (id: string) => send({ m: 'unsay', id }),
      raiseHand: (up: boolean) => send({ m: 'hand', up }),
      giveControl: (to: string, on: boolean) => send({ m: 'control', to, on }),
      askShare: (to: string) => send({ m: 'ask-share', to }),
      stopShare: () => send({ m: 'share-stop' }),
      expel: (to: string) => send({ m: 'expel', to }),
      refuseShare: () => send({ m: 'share-no' }),
      unblockSound: () => listener?.unblock(),
    },
  };
}
