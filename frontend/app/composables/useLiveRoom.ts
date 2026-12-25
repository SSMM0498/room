import type { FromServer, LiveKinds, LiveMessage, LiveRoomView, ToServer } from '~/lib/arduino/live/protocol';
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
  /** The live is over for this browser. */
  onOver: (role: 'host' | 'guest') => void;
}

const FLUSH_MS = 40;
const RETRIES = 8;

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
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let closing = false;
  /** Grows with each attempt to connect, so that an abandoned one stops. */
  let attempt = 0;
  /** Where the lives are, when it is not the host of the pages. */
  const liveOrigin = String(useRuntimeConfig().public.LIVE_ORIGIN || '');

  function retry() {
    if (closing || !role.value) return;
    if (retries >= RETRIES) return over('lost');
    retryTimer = setTimeout(connect, Math.min(8000, 500 * 2 ** retries++));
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
      if (mine !== attempt) return;
      if (!answer) return retry();
      if (answer.ticket) url.searchParams.set('ticket', answer.ticket);
    }
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    const opened = new WebSocket(url);
    socket = opened;
    opened.binaryType = 'arraybuffer';
    opened.onmessage = (event: MessageEvent<string | ArrayBuffer>) => {
      if (socket !== opened) return;
      if (typeof event.data === 'string') receive(JSON.parse(event.data) as FromServer<K>);
      else listener?.receive(new Uint8Array(event.data));
    };
    opened.onclose = () => {
      if (socket !== opened) return;
      socket = null;
      connected.value = false;
      retry();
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
    void connect();
  }

  function disconnect() {
    closing = true;
    attempt++;
    if (retryTimer) clearTimeout(retryTimer);
    retryTimer = null;
    socket?.close();
    socket = null;
    connected.value = false;
  }

  function receive(message: FromServer<K>) {
    switch (message.m) {
      case 'hello':
        retries = 0;
        connected.value = true;
        title.value = message.title;
        author.value = message.author;
        me.value = message.you;
        messages.value = message.messages;
        o.onHello(message as Hello<K>);
        roomIs(message.room);
        break;
      case 'room':
        roomIs(message.room);
        break;
      case 'say':
        messages.value = [...messages.value.slice(-199), message.message];
        break;
      case 'unsay':
        messages.value = messages.value.filter(known => known.id !== message.id);
        break;
      case 'error':
        if (message.code === 'too-fast') o.notify(say('Un message à la fois', 'One message at a time'), undefined, 'warning');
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
      replaced: ['Vous suivez ce live dans une autre fenêtre', 'You are in this live in another window'],
      lost: ['Connexion au live perdue', 'Connection to the live lost'],
      full: ['Ce live est complet', 'This live is full'],
    };
    o.notify(say(...texts[reason]), wasHost ? say('Votre enregistrement est gardé.', 'Your recording is kept.') : undefined, reason === 'finished' ? 'success' : 'warning');
    o.onOver(role.value);
  }

  /** Announces a live, whose workshop is already being recorded, and enters its room. */
  async function open(name: string, stream: MediaStream | null, speaking: () => boolean) {
    const { id } = await $fetch<{ id: string }>('/api/live', { method: 'POST', body: { title: name, workshop: o.workshop } });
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
    me.value = null;
    soundBlocked.value = false;
    dropQueue();
  }

  return {
    role, liveId, title, author, me, messages, room, connected, soundBlocked,
    text: say, send, enter, open, couldNotStart, endAsHost, disconnect, listen, silence, flush, queue, dropQueue, reset,
    /** What the page calls directly. */
    actions: {
      say: (text: string) => send({ m: 'say', text }),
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
