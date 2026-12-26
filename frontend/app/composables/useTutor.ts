import type { TutorCheckpoint, TutorContent, TutorEvent, TutorLevel, TutorRequest, TutorStatus } from '#shared/types/tutor';
import type { ArduinoMontage } from '~/types/arduino';

export type TutorProblem = 'account' | 'verify' | 'quota' | 'help' | 'rate_limited' | 'down' | 'cut';

/** What the tutor is given of the Arduino workshop. */
export interface TutorBench { montage: Pick<ArduinoMontage, 'format' | 'parts' | 'wires' | 'code'>; checkpoint?: TutorCheckpoint }

export interface TutorMessage {
  key: number;
  question: string;
  /** Asks more help on the question before: it is not written again. */
  more: boolean;
  explain: boolean;
  /** Of the exchange on the server, once the answer has begun. */
  id: string | null;
  after: string | null;
  level: TutorLevel;
  inWorkshop: boolean;
  text: string;
  contents: TutorContent[];
  show: { parts: string[]; wires: string[]; line?: number } | null;
  fix: { line: number; before: string; after: string; applied: boolean } | null;
  state: 'waiting' | 'writing' | 'done' | 'failed';
  problem: TutorProblem | null;
  useful: boolean | null;
}

let running: AbortController | null = null;
let nextKey = 1;
const newThread = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), byte => byte.toString(16).padStart(2, '0')).join('');

/**
 * The conversation with the tutor. It is the same one in the search field and in
 * the workshop, so it goes on from one to the other.
 */
export const useTutor = () => {
  const user = useAuthUser();
  const { locale } = useNuxtApp().$i18n;
  const status = useState<TutorStatus | null>('tutor-status', () => null);
  const messages = useState<TutorMessage[]>('tutor-messages', () => []);
  const thread = useState('tutor-thread', () => '');
  const owner = useState<string | null>('tutor-owner', () => null);

  const enabled = computed(() => status.value?.enabled ?? false);
  const busy = computed(() => messages.value.some(one => one.state === 'waiting' || one.state === 'writing'));

  /** Reads whether there is a tutor. The conversation of another account is forgotten. */
  async function refresh() {
    const now = user.value?.id ?? '';
    if (owner.value === now && status.value) return;
    if (owner.value !== null && owner.value !== now) restart();
    owner.value = now;
    status.value = await $fetch<TutorStatus>('/api/tutor').catch(() => null);
  }

  function restart() {
    running?.abort();
    running = null;
    messages.value = [];
    thread.value = '';
  }

  function ask(question: string, options: { bench?: TutorBench; explain?: boolean } = {}) {
    const text = question.trim().slice(0, 1000);
    if (!text) return;
    void send(add({ question: text, explain: options.explain ?? false, level: options.explain ? 3 : 1, inWorkshop: !!options.bench }), options.bench);
  }

  function more(message: TutorMessage, level: 2 | 3, bench?: TutorBench) {
    if (!message.id) return;
    void send(add({ question: message.question, more: true, after: message.id, level, inWorkshop: !!bench }), bench);
  }

  function retry(message: TutorMessage, bench?: TutorBench) {
    messages.value = messages.value.filter(one => one.key !== message.key);
    const { question, more: isMore, explain, after, level } = message;
    void send(add({ question, more: isMore, explain, after, level, inWorkshop: !!bench }), bench);
  }

  function add(fields: Partial<TutorMessage>): TutorMessage {
    messages.value.push({
      key: nextKey++, question: '', more: false, explain: false, id: null, after: null, level: 1, inWorkshop: false,
      text: '', contents: [], show: null, fix: null, state: 'waiting', problem: null, useful: null, ...fields,
    });
    return messages.value.at(-1)!;
  }

  const fail = (message: TutorMessage, problem: TutorProblem) => {
    message.state = 'failed';
    message.problem = problem;
  };

  async function send(message: TutorMessage, bench?: TutorBench) {
    if (!user.value) return fail(message, 'account');
    if (!user.value.verified) return fail(message, 'verify');
    thread.value ||= newThread();
    const mine = running = new AbortController();
    const body: TutorRequest = {
      thread: thread.value,
      locale: locale.value === 'fr' ? 'fr' : 'en',
      ...(message.after ? { after: message.after, level: message.level } : { question: message.question, explain: message.explain }),
      ...(bench ? { montage: bench.montage, checkpoint: bench.checkpoint } : {}),
    };
    try {
      const response = await fetch('/api/tutor', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: mine.signal });
      if (!response.ok || !response.body) {
        const code = (await response.json().catch(() => null) as { data?: { code?: string } } | null)?.data?.code;
        if (code === 'quota' && status.value) status.value.remaining = 0;
        return fail(message, response.status === 401 ? 'account' : response.status === 403 ? 'verify' : code === 'quota' || code === 'help' || code === 'rate_limited' ? code : 'down');
      }
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
      let rest = '';
      for (;;) {
        const { value, done } = await reader.read();
        const frames = (rest + (value ?? '')).split('\n\n');
        rest = frames.pop() ?? '';
        for (const frame of frames) receive(message, JSON.parse(frame.slice('data: '.length)) as TutorEvent);
        if (done) break;
      }
      if (message.state !== 'done' && message.state !== 'failed') fail(message, 'cut');
    } catch {
      // A conversation that was put away has nobody left to tell.
      if (!mine.signal.aborted) fail(message, message.text ? 'cut' : 'down');
    } finally {
      if (running === mine) running = null;
    }
  }

  function receive(message: TutorMessage, event: TutorEvent) {
    switch (event.type) {
      case 'start':
        message.id = event.id;
        message.level = event.level;
        if (status.value) status.value.remaining = event.remaining;
        break;
      case 'text':
        message.state = 'writing';
        message.text += event.delta;
        break;
      case 'contents': message.contents = event.contents; break;
      case 'show': message.show = { parts: event.parts, wires: event.wires, line: event.line }; break;
      case 'fix': message.fix = { line: event.line, before: event.before, after: event.after, applied: false }; break;
      case 'done': message.state = 'done'; break;
      case 'cut':
        if (status.value) status.value.remaining = event.remaining;
        fail(message, message.text ? 'cut' : 'down');
        break;
    }
  }

  async function review(message: TutorMessage, useful: boolean) {
    if (!message.id) return;
    const before = message.useful;
    message.useful = useful;
    await $fetch(`/api/tutor/${message.id}/review`, { method: 'PUT', body: { useful } }).catch(() => { message.useful = before; });
  }

  return { status, enabled, busy, messages, refresh, restart, ask, more, retry, review };
};
