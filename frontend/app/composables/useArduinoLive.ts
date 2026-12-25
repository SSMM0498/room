import type { Ref } from 'vue';
import type { ArduinoMontage } from '~/types/arduino';
import { getApiErrorMessage } from '~/utils/api-error';
import { CourseRecorder } from '~/lib/arduino/course/recorder';
import { applyCircuitPatch, applyEvent, clone, diffCircuit, diffText } from '~/lib/arduino/course/state';
import type { CourseEvent, CoursePeer, CoursePointer, CourseProgram, CourseState } from '~/lib/arduino/course/types';
import { applyStep, dropLooseWires, MontageGuest, MontageOwner } from '~/lib/arduino/live/merge';
import { recentPrograms } from '~/lib/arduino/live/protocol';
import type { FromServer, LiveMessage, LiveOp, LiveRoomView, LiveStage, ToServer } from '~/lib/arduino/live/protocol';
import { sendVoice, VoiceListener } from '~/lib/arduino/live/voice';
import type { PublicUser } from '#shared/types/school';
import type { CourseMode, CourseWorkshop } from './useArduinoCourse';

/**
 * A live in the workshop, on both sides.
 *
 * The instructor records a course as usual: each event is also sent, as it
 * comes, to those who follow. A learner then does one of four things (`stance`):
 * - `follow`: their workshop shows the instructor's, a fraction of a second later;
 * - `control`: they change the instructor's montage, with the instructor;
 * - `try`: they work alone on a copy, and the live goes on without them;
 * - `share`: their own montage is the one everyone sees.
 *
 * Whoever's montage is on show owns it: the others send what they change, and
 * the owner's browser applies it (lib/arduino/live/merge.ts).
 */
export type LiveStance = 'follow' | 'control' | 'try' | 'share';

/** What this composable uses of `useArduinoCourse`. */
export interface LiveCourse {
  mode: Ref<CourseMode>;
  recPaused: Ref<boolean>;
  peers: Ref<Record<string, CoursePeer>>;
  recorder: () => CourseRecorder | null;
  /** Makes a recorder capture the workshop outside a recording, or stops it (null). */
  attachRecorder: (recorder: CourseRecorder | null) => void;
  stream: () => MediaStream | null;
  capture: () => void;
  startRecording: (withVoice: boolean) => Promise<void>;
  finishRecording: () => Promise<void>;
  setPrograms: (programs: Record<string, CourseProgram>) => void;
  showState: (state: CourseState) => void;
  showEvent: (event: CourseEvent, state: CourseState) => void;
  showGestures: (ui: CourseState['ui'] | null) => void;
  drawSim: (sim: CourseState['sim'], clock: { epoch: number; cycles: number } | null) => void;
  /** Puts the visitor's own montage aside and shows someone else's workshop. */
  openView: (title: string) => void;
  closeView: () => void;
}

/** The learner's workshop is this far behind, which hides an uneven network and matches the voice. */
const DELAY_MS = 250;
/** Beyond this, the instructor's clock stood still (a pause): start again from it. */
const LATE_MS = 1500;
const TICK_MS = 33;
const FLUSH_MS = 40;
const TOUCH_MS = 50;
const CYCLES_PER_MILLI = 16_000;
const RETRIES = 8;

const isMontageEvent = (event: CourseEvent) => event.a === 'circuit' || event.a === 'code' || event.a === 'blocks';

/** Where a simulation seen from far is: its last report, then real time. */
class FarClock {
  private epoch = 0;
  private cycles = 0;
  private at = 0;

  saw(event: CourseEvent) {
    if (event.a === 'sim:start') this.set(0, 0);
    else if (event.a === 'sim:reset') this.set(this.epoch + 1, 0);
    else if (event.a === 'sim:clock') this.set(event.e, event.c);
  }

  private set(epoch: number, cycles: number) {
    this.epoch = epoch;
    this.cycles = cycles;
    this.at = performance.now();
  }

  get now() {
    return { epoch: this.epoch, cycles: Math.round(this.cycles + Math.min(600, performance.now() - this.at) * CYCLES_PER_MILLI) };
  }
}

export function useArduinoLive(w: CourseWorkshop, course: LiveCourse) {
  const fr = () => w.locale.value === 'fr';
  const say = (french: string, english: string) => (fr() ? french : english);

  const role = ref<'host' | 'guest' | null>(null);
  const liveId = ref<string | null>(null);
  const title = ref('');
  const author = shallowRef<PublicUser | null>(null);
  const me = ref<string | null>(null);
  const messages = ref<LiveMessage[]>([]);
  const room = shallowRef<LiveRoomView | null>(null);
  const stance = ref<LiveStance>('follow');
  const connected = ref(false);
  const starting = ref(false);
  /** The browser waits for a click before it plays the voice. */
  const soundBlocked = ref(false);
  /** The copy a learner worked on, kept while they follow again. */
  const copy = shallowRef<ArduinoMontage | null>(null);
  /** The live its instructor just ended, whose recording waits for a title. */
  const ended = shallowRef<{ title: string } | null>(null);
  /** Instructor: a learner's montage is on show. */
  const showingShare = ref(false);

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
      if (typeof event.data === 'string') receive(JSON.parse(event.data) as FromServer);
      else listener?.receive(new Uint8Array(event.data));
    };
    opened.onclose = () => {
      if (socket !== opened) return;
      socket = null;
      connected.value = false;
      retry();
    };
  }

  function send(message: ToServer) {
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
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

  function receive(message: FromServer) {
    switch (message.m) {
      case 'hello':
        retries = 0;
        connected.value = true;
        title.value = message.title;
        author.value = message.author;
        me.value = message.you;
        messages.value = message.messages;
        if (role.value === 'host') {
          sendStage('open');
          send({ m: 'pause', on: course.recPaused.value });
        } else if (message.stage) {
          openStage(message.stage);
        }
        roomIs(message.room);
        break;
      case 'open':
        openStage(message.stage);
        break;
      case 'prog':
        programs[message.id] = message.program;
        break;
      case 'ev':
        arrived(message.events, message.ack);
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
      case 'op':
        applyOp(message.from, message.op);
        break;
      case 'touch':
        course.recorder()?.relay({ t: 0, a: 'ui:peer', p: { id: message.from, peer: { name: message.name, n: message.n, ...message.touch } } });
        break;
      case 'share':
        showShare(message.from, message.stage);
        break;
      case 'share-prog':
        sharePrograms[message.id] = message.program;
        break;
      case 'share-ev':
        shareArrived(message.events, message.ack);
        break;
      case 'error':
        if (message.code === 'too-fast') w.notify(say('Un message à la fois', 'One message at a time'), undefined, 'warning');
        else if (message.code === 'full' && role.value === 'host') w.notify(say('Trois personnes ont déjà la main', 'Three people already have control'), undefined, 'warning');
        else if (message.code === 'full') over('full');
        break;
      case 'end':
        over(message.reason);
        break;
    }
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
    w.notify(say(...texts[reason]), wasHost ? say('Votre enregistrement est gardé.', 'Your recording is kept.') : undefined, reason === 'finished' ? 'success' : 'warning');
    // What was taught is not lost: it is offered as a course.
    if (wasHost && course.mode.value === 'recording') void course.finishRecording();
    else leave();
  }

  // ------------------------------------------------- Owner of what is on show

  let owner = new MontageOwner();
  let edits = 0;
  let batch: CourseEvent[] = [];
  let flushTimer: ReturnType<typeof setTimeout> | null = null;

  function flush(ack?: string) {
    if (flushTimer) clearTimeout(flushTimer);
    flushTimer = null;
    if (batch.length === 0 && ack === undefined) return;
    send({ m: 'ev', events: batch, ...(ack === undefined ? {} : { ack }) });
    batch = [];
  }

  /** Given to the recorder: every event it keeps also leaves for the others. */
  const recorderHooks = {
    onEvent(event: CourseEvent) {
      if (event.a === 'ui:peer') course.peers.value = { ...course.recorder()?.peers };
      if (!role.value) return;
      owner.saw(event);
      if (event.a === 'code') edits++;
      batch.push(event);
      flushTimer ??= setTimeout(() => flush(), FLUSH_MS);
    },
    onProgram(id: string, program: CourseProgram) {
      if (!role.value) return;
      flush();
      send({ m: 'prog', id, program });
    },
  };

  function sendStage(m: 'open' | 'share') {
    const recorder = course.recorder();
    if (!recorder) return;
    course.capture();
    if (flushTimer) clearTimeout(flushTimer);
    flushTimer = null;
    // The state already holds what was waiting.
    batch = [];
    const { state, programs } = recorder.current;
    send({ m, stage: { state, programs: recentPrograms(programs, state), rev: edits } });
  }

  /** Someone changed this workshop from theirs. */
  function applyOp(from: string, op: LiveOp) {
    const allowed = !course.recPaused.value && !showingShare.value && (role.value === 'host' || stance.value === 'share');
    if (op.k === 'step') {
      flush();
      if (allowed) {
        course.capture();
        flush();
        const step = owner.place(op.step);
        const next = clone(w.montage.value);
        applyStep(next, step);
        dropLooseWires(next);
        showMontage(next);
        if (step.circuit) w.patchHistory(step.circuit);
        course.capture();
      }
      // Even when nothing changed: they wait for this answer before they send the next step.
      flush(from);
      return;
    }
    if (allowed) w.act(op);
  }

  /** Brings the workshop to this montage by changing only what differs: nobody loses their place. */
  function showMontage(next: ArduinoMontage) {
    const montage = w.montage.value;
    const patch = diffCircuit(montage, next);
    if (patch) applyCircuitPatch(montage, patch);
    const blocks = next.code.mode === 'blocks' ? JSON.stringify(next.code.blocks ?? null) : null;
    if ((montage.code.mode ?? 'text') !== (next.code.mode ?? 'text') || (blocks !== null && blocks !== JSON.stringify(montage.code.blocks ?? null))) {
      montage.code = clone(next.code);
      return;
    }
    const edit = diffText(montage.code.text, next.code.text);
    if (!edit) return;
    w.editor()?.applyEdit(edit.o, edit.d, edit.s, true);
    if (montage.code.text !== next.code.text) montage.code.text = next.code.text;
  }

  // ------------------------------------------------------------- Instructor

  let stopVoice: (() => void) | null = null;

  async function start(name: string, withVoice: boolean) {
    if (role.value || starting.value || course.mode.value !== 'edit') return;
    starting.value = true;
    ended.value = null;
    try {
      // The microphone first: a live is not announced before its author can speak.
      await course.startRecording(withVoice);
      if ((course.mode.value as CourseMode) !== 'recording') return;
      const { id } = await $fetch<{ id: string }>('/api/live', { method: 'POST', body: { title: name } });
      role.value = 'host';
      liveId.value = id;
      title.value = name;
      closing = false;
      retries = 0;
      connect();
      const stream = course.stream();
      if (stream) {
        stopVoice = await sendVoice(stream, () => course.mode.value === 'recording' && !course.recPaused.value, (packet) => {
          if (socket?.readyState === WebSocket.OPEN && socket.bufferedAmount < 100_000) socket.send(packet);
        }).catch((error) => {
          console.error('[Live] No voice', error);
          w.notify(say('Votre voix n’est pas diffusée', 'Your voice is not broadcast'), say('Elle reste enregistrée pour la rediffusion.', 'It is still recorded for the replay.'), 'warning');
          return null;
        });
      }
    } catch (error) {
      console.error('[Live] Could not start', error);
      w.notify(say('Le live n’a pas démarré', 'The live did not start'), getApiErrorMessage(error, say('Votre atelier continue d’être enregistré.', 'Your workshop is still being recorded.')), 'error');
    } finally {
      starting.value = false;
    }
  }

  // The recording ends: so does the live.
  watch(course.mode, (mode, before) => {
    if (role.value !== 'host' || before !== 'recording' || mode === 'recording') return;
    const id = liveId.value;
    ended.value = { title: title.value };
    stopVoice?.();
    stopVoice = null;
    disconnect();
    reset();
    if (id) void $fetch(`/api/live/${id}/end`, { method: 'POST' }).catch(() => { /* over already */ });
  });
  watch(course.recPaused, (on) => {
    if (role.value !== 'host') return;
    flush();
    send({ m: 'pause', on });
  });

  /** Before the recording ends: the learner's montage gives way, so that the course ends on the instructor's. */
  function beforeFinish() {
    if (role.value === 'host') hideShare();
  }

  // -- A learner's montage, seen by the instructor

  let shareFrom = '';
  let shareState: CourseState | null = null;
  let sharePrograms: Record<string, CourseProgram> = {};
  let ownMontage: ArduinoMontage | null = null;
  const shareClock = new FarClock();
  const nameOf = (id: string) => room.value?.people.find(person => person.id === id)?.user.username ?? '';
  const colourOf = (id: string) => room.value?.people.find(person => person.id === id)?.n ?? 1;

  function showShare(from: string, stage: LiveStage) {
    const recorder = course.recorder();
    if (role.value !== 'host' || !recorder) return;
    if (!shareState) {
      w.stopSimulation();
      ownMontage = clone(w.montage.value);
    }
    shareFrom = from;
    shareState = stage.state;
    sharePrograms = stage.programs;
    merge = new MontageGuest(stage.state.montage, stage.rev);
    showingShare.value = true;
    course.setPrograms(sharePrograms);
    w.montage.value = clone(stage.state.montage);
    w.resetHistory();
    w.reserveIds(9000);
    w.clearSerial();
    w.compilerProblems.value = [];
    w.getRuntime().setSoundSource('course');
    course.capture();
    recorder.serialCleared();
    recorder.relay({ t: 0, a: 'compile', p: null });
    void nextTick(() => w.workbench()?.fitToScreen());
    startTicking();
  }

  function shareArrived(events: CourseEvent[], ack?: string) {
    const recorder = course.recorder();
    if (!shareState || !merge || !recorder) return;
    const montage = events.filter(isMontageEvent);
    if (montage.length > 0 || ack !== undefined) {
      const mine = ack === me.value;
      showMontage(merge.receive(montage, mine, w.montage.value));
      if (!mine) patchHistory(montage);
      course.capture();
    }
    for (const event of events) {
      applyEvent(shareState, event);
      shareClock.saw(event);
      if (event.a === 'ui:pointer' || event.a === 'code:sel') {
        recorder.relay({ t: 0, a: 'ui:peer', p: { id: shareFrom, peer: { name: nameOf(shareFrom), n: colourOf(shareFrom), pointer: shareState.ui.pointer, sel: shareState.ui.sel } } });
      } else if (event.a === 'compile' || event.a === 'sim:start') {
        course.showEvent(event, shareState);
        // Programs have other names in this recording.
        const known = (id: string) => (sharePrograms[id] ? recorder.addProgram(sharePrograms[id]!) : id);
        if (event.a === 'sim:start') recorder.relay({ ...event, p: { ...event.p, program: known(event.p.program) } });
        else recorder.relay(event.p?.ok ? { ...event, p: { ...event.p, program: known(event.p.program) } } : event);
      } else if (event.a.startsWith('sim:') || event.a === 'ui:serial-clear') {
        course.showEvent(event, shareState);
        recorder.relay(event);
      }
    }
    sendStep();
  }

  function hideShare() {
    const recorder = course.recorder();
    if (!shareState) return;
    if (recorder && shareState.sim) recorder.relay({ t: 0, a: 'sim:stop' });
    recorder?.relay({ t: 0, a: 'ui:peer', p: { id: shareFrom, peer: null } });
    course.drawSim(null, null);
    shareState = null;
    merge = null;
    showingShare.value = false;
    w.getRuntime().setSoundSource('simulation');
    if (ownMontage) w.montage.value = ownMontage;
    ownMontage = null;
    w.resetHistory();
    w.clearSerial();
    w.compilerProblems.value = [];
    if (recorder) {
      course.capture();
      recorder.serialCleared();
      recorder.relay({ t: 0, a: 'compile', p: null });
    }
    stopTicking();
  }

  // ---------------------------------------------------------------- Learner

  let state: CourseState | null = null;
  let programs: Record<string, CourseProgram> = {};
  /** Program edits already in `state`. */
  let rev = 0;
  let queue: Array<{ due: number; events: CourseEvent[]; ack?: string }> = [];
  let base: number | null = null;
  let merge: MontageGuest | null = null;
  let listener: VoiceListener | null = null;
  let ticking: ReturnType<typeof setInterval> | null = null;
  const clock = new FarClock();

  function join(id: string) {
    if (role.value || course.mode.value === 'recording') return;
    role.value = 'guest';
    liveId.value = id;
    stance.value = 'follow';
    closing = false;
    retries = 0;
    course.openView('');
    w.getRuntime().setSoundSource('course');
    listener = new VoiceListener((blocked) => { soundBlocked.value = blocked; });
    connect();
    startTicking();
  }

  function openStage(stage: LiveStage) {
    state = stage.state;
    programs = stage.programs;
    rev = stage.rev;
    queue = [];
    base = null;
    course.setPrograms(programs);
    if (stance.value === 'follow') follow();
    else if (stance.value === 'control') startControl();
  }

  function arrived(events: CourseEvent[], ack?: string) {
    if (!state) return;
    if (stance.value !== 'follow') return play(events, ack);
    if (events.length === 0) return;
    const now = performance.now();
    const lag = now - events[0]!.t;
    if (base === null || lag < base || lag > base + LATE_MS) base = lag;
    queue.push({ due: events[0]!.t + base + DELAY_MS, events, ack });
  }

  function play(events: CourseEvent[], ack?: string) {
    if (!state) return;
    const now = stance.value;
    for (const event of events) {
      applyEvent(state, event);
      clock.saw(event);
      if (event.a === 'code') rev++;
      if (now === 'follow') course.showEvent(event, state);
      else if (now === 'control') showBesideMine(event);
    }
    if (now === 'control' && merge) {
      const montage = events.filter(isMontageEvent);
      if (montage.length > 0 || ack !== undefined) {
        const mine = ack === me.value;
        showMontage(merge.receive(montage, mine, w.montage.value));
        if (!mine) patchHistory(montage);
      }
      sendStep();
    } else if (now === 'share' && events.some(event => event.a === 'ui:pointer' || event.a === 'ui:peer')) {
      course.showGestures({ ...state.ui, draft: undefined });
    }
    showPeers();
  }

  /** With control, the instructor's changes show, but not where they look: each one keeps their own view. */
  function showBesideMine(event: CourseEvent) {
    if (!state || isMontageEvent(event)) return;
    if (event.a === 'code:sel') w.editor()?.showSelection(event.p.a, event.p.h, false);
    else if (event.a !== 'code:top' && event.a !== 'ui:tab' && event.a !== 'ui:select' && event.a !== 'ui:view') course.showEvent(event, state);
  }

  /** The others' pointers: one does not see one's own twice. */
  function showPeers() {
    const shown = stance.value === 'try' ? {} : { ...state?.ui.peers };
    if (me.value) Reflect.deleteProperty(shown, me.value);
    course.peers.value = shown;
  }

  function catchUp() {
    const waiting = queue;
    queue = [];
    for (const item of waiting) play(item.events, item.ack);
  }

  function tick() {
    if (role.value === 'host') {
      if (shareState) course.drawSim(shareState.sim, shareClock.now);
      return;
    }
    const now = performance.now();
    while (queue.length > 0 && queue[0]!.due <= now) {
      const item = queue.shift()!;
      play(item.events, item.ack);
    }
    if (state && (stance.value === 'follow' || stance.value === 'control')) course.drawSim(state.sim, clock.now);
  }

  function startTicking() {
    ticking ??= setInterval(tick, TICK_MS);
  }
  function stopTicking() {
    if (ticking) clearInterval(ticking);
    ticking = null;
  }

  /** The workshop shows the instructor's again. */
  function follow() {
    merge = null;
    stance.value = 'follow';
    if (!state) return;
    course.mode.value = 'watch';
    w.getRuntime().setSoundSource('course');
    w.resetHistory();
    course.showState(state);
    w.setSerial(state.out ?? '');
    showPeers();
  }

  function startControl() {
    if (!state) return;
    leaveCopy();
    catchUp();
    course.showState(state);
    w.setSerial(state.out ?? '');
    stance.value = 'control';
    merge = new MontageGuest(state.montage, rev);
    course.mode.value = 'try';
    w.getRuntime().setSoundSource('course');
    w.resetHistory();
    w.selectedPartIds.value = new Set();
    w.selectedWireIds.value = new Set();
    w.reserveIds(1000 * (room.value?.people.find(person => person.id === me.value)?.n ?? 1));
    showPeers();
  }

  /** A learner tries on their own: a new copy of what is shown, or the one they left. */
  function tryAlone(resume = false) {
    if (stance.value !== 'follow' || !state) return;
    if (!me.value) {
      w.notify(say('Connectez-vous pour essayer', 'Sign in to try'), undefined, 'warning');
      return;
    }
    catchUp();
    workAlone(clone(resume && copy.value ? copy.value : state.montage));
  }

  function workAlone(montage: ArduinoMontage) {
    course.drawSim(null, null);
    course.showGestures(null);
    course.setPrograms({});
    stance.value = 'try';
    course.mode.value = 'try';
    w.montage.value = montage;
    w.getRuntime().setSoundSource('simulation');
    w.editor()?.showSelection(null, null);
    w.selectedPartIds.value = new Set();
    w.selectedWireIds.value = new Set();
    w.compilerProblems.value = [];
    w.compileResult.value = null;
    w.clearSerial();
    w.resetHistory();
    showPeers();
  }

  /** Puts the learner's copy aside, to find it again. */
  function leaveCopy() {
    if (stance.value === 'share') endShare();
    if (stance.value !== 'try') return;
    w.stopSimulation();
    copy.value = clone(w.montage.value);
    course.setPrograms(programs);
  }

  function backToLive() {
    if (stance.value !== 'try') return;
    leaveCopy();
    follow();
  }

  // -- Sharing one's montage

  let shareTimer: ReturnType<typeof setInterval> | null = null;
  let shareConfirmed = false;

  function acceptShare(montage: ArduinoMontage) {
    if (role.value !== 'guest' || stance.value === 'share') return;
    if (stance.value === 'try') w.stopSimulation();
    else workAlone(clone(montage));
    // One's edits are counted from here, as a new recording.
    owner = new MontageOwner();
    edits = 0;
    batch = [];
    const recorder = new CourseRecorder({ montage: w.montage.value, locale: w.locale.value, now: () => performance.now(), ...recorderHooks });
    recorder.start();
    course.attachRecorder(recorder);
    stance.value = 'share';
    shareConfirmed = false;
    sendStage('share');
    shareTimer = setInterval(() => recorder.tick(), 200);
    void nextTick(() => w.workbench()?.fitToScreen());
  }

  function refuseShare() {
    send({ m: 'share-no' });
  }

  /** The montage stays theirs: they go on alone with it. */
  function endShare() {
    if (stance.value !== 'share') return;
    if (shareTimer) clearInterval(shareTimer);
    shareTimer = null;
    course.attachRecorder(null);
    course.showGestures(null);
    stance.value = 'try';
    showPeers();
  }

  function stopSharing() {
    send({ m: 'share-stop' });
    endShare();
  }

  // ------------------------------------------------------------ Both sides

  function roomIs(next: LiveRoomView) {
    room.value = next;
    if (role.value === 'host') {
      if (shareState && next.sharing !== shareFrom) hideShare();
      // Whoever no longer takes part has no pointer.
      for (const id of Object.keys(course.peers.value)) {
        if (id !== next.sharing && !next.people.some(person => person.id === id && person.control)) {
          course.recorder()?.relay({ t: 0, a: 'ui:peer', p: { id, peer: null } });
        }
      }
      return;
    }
    const myself = next.people.find(person => person.id === me.value);
    if (myself?.control && stance.value !== 'control') {
      startControl();
      w.notify(say('Vous avez la main', 'You have control'), say('Vous modifiez le montage de l’instructeur avec lui.', 'You are changing the instructor’s montage together.'));
    } else if (!myself?.control && stance.value === 'control') {
      follow();
      w.notify(say('Vous n’avez plus la main', 'You no longer have control'), undefined, 'warning');
    }
    if (stance.value === 'share') {
      if (next.sharing === me.value) shareConfirmed = true;
      else if (shareConfirmed) endShare();
    }
  }

  function patchHistory(events: CourseEvent[]) {
    for (const event of events) if (event.a === 'circuit') w.patchHistory(event.p);
  }

  /** The workshop on screen is someone else's: what is done in it goes to them. */
  const remote = computed(() => stance.value === 'control' || showingShare.value);

  function sendStep() {
    if (!merge || !remote.value) return;
    const step = merge.next(w.montage.value);
    if (step) send({ m: 'op', op: { k: 'step', step } });
  }
  watch(w.montage, sendStep, { deep: true });

  /** True when the gesture was sent to the owner of the workshop on screen: there is nothing to do here. */
  function forward(op: LiveOp): boolean {
    if (!remote.value) return false;
    sendStep();
    send({ m: 'op', op });
    return true;
  }

  const touch: { pointer: CoursePointer | null; sel: [number, number] | null } = { pointer: null, sel: null };
  let touchTimer: ReturnType<typeof setTimeout> | null = null;
  function touched(change: Partial<typeof touch>) {
    if (role.value !== 'guest' || stance.value !== 'control') return;
    Object.assign(touch, change);
    touchTimer ??= setTimeout(() => {
      touchTimer = null;
      if (stance.value !== 'control') return;
      const { pointer } = touch;
      send({ m: 'touch', touch: { sel: touch.sel, pointer: pointer && { ...pointer, x: Math.round(pointer.x), y: Math.round(pointer.y) } } });
    }, TOUCH_MS);
  }

  function reset() {
    role.value = null;
    liveId.value = null;
    room.value = null;
    messages.value = [];
    me.value = null;
    stance.value = 'follow';
    soundBlocked.value = false;
    copy.value = null;
    course.peers.value = {};
    owner = new MontageOwner();
    edits = 0;
    batch = [];
    if (flushTimer) clearTimeout(flushTimer);
    flushTimer = null;
    queue = [];
    state = null;
    merge = null;
    programs = {};
    stopTicking();
  }

  /** A learner leaves the live and finds their own montage again. */
  function leave() {
    if (role.value !== 'guest') return;
    if (stance.value === 'share') endShare();
    w.stopSimulation();
    listener?.dispose();
    listener = null;
    disconnect();
    course.setPrograms({});
    course.drawSim(null, null);
    reset();
    course.closeView();
  }

  function dispose() {
    stopVoice?.();
    stopVoice = null;
    if (role.value === 'guest') leave();
    disconnect();
    reset();
  }

  return {
    role, liveId, title, author, me, messages, room, stance, connected, starting, soundBlocked, copy, showingShare, remote, ended,
    start,
    join,
    leave,
    say: (text: string) => send({ m: 'say', text }),
    unsay: (id: string) => send({ m: 'unsay', id }),
    raiseHand: (up: boolean) => send({ m: 'hand', up }),
    giveControl: (to: string, on: boolean) => send({ m: 'control', to, on }),
    askShare: (to: string) => send({ m: 'ask-share', to }),
    stopShare: () => send({ m: 'share-stop' }),
    expel: (to: string) => send({ m: 'expel', to }),
    acceptShare,
    refuseShare,
    stopSharing,
    tryAlone,
    backToLive,
    unblockSound: () => listener?.unblock(),
    // For useArduinoCourse
    recorderHooks,
    beforeFinish,
    forward,
    touched,
    dispose,
  };
}
