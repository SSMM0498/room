import type { Ref } from 'vue';
import type { DesignModel } from '~/types/design';
import { LiveDelay } from '~/lib/arduino/live/delay';
import type { FromServer, LiveRoomView } from '~/lib/arduino/live/protocol';
import { DesignRecorder } from '~/lib/design/course/recorder';
import { applyDesignEvent, clone } from '~/lib/design/course/state';
import type { DesignCourseState, DesignEvent, DesignPeer, DesignPointer, ModelPatch } from '~/lib/design/course/types';
import { ModelGuest, withStep } from '~/lib/design/live/merge';
import type { DesignLive, DesignLiveOp, DesignLiveStage } from '~/lib/design/live/protocol';
import type { DesignCourseMode, DesignCourseWorkshop } from './useDesignCourse';
import type { LiveStance } from './useLiveRoom';

/** What this composable uses of `useDesignCourse`. */
export interface DesignLiveCourse {
  mode: Ref<DesignCourseMode>;
  recPaused: Ref<boolean>;
  peers: Ref<Record<string, DesignPeer>>;
  recorder: () => DesignRecorder | null;
  /** Makes a recorder capture the workshop outside a recording, or stops it (null). */
  attachRecorder: (recorder: DesignRecorder | null) => void;
  stream: () => MediaStream | null;
  capture: () => void;
  startRecording: (withVoice: boolean) => Promise<void>;
  finishRecording: () => Promise<void>;
  showState: (state: DesignCourseState) => void;
  showEvent: (event: DesignEvent, state: DesignCourseState) => void;
  /** The instructor's pointer, beside one's own work; null hides it. */
  showPointer: (pointer: DesignPointer | null) => void;
  /** Puts the visitor's own model aside and shows someone else's workshop. */
  openView: () => void;
  closeView: () => void;
}

const TICK_MS = 33;
const TOUCH_MS = 50;

const isModelEvent = (event: DesignEvent): event is Extract<DesignEvent, { a: 'model' }> => event.a === 'model';
const roundPointer = (pointer: DesignPointer): DesignPointer => ('p' in pointer
  ? { p: [Math.round(pointer.p[0] * 10) / 10, Math.round(pointer.p[1] * 10) / 10, Math.round(pointer.p[2] * 10) / 10] }
  : { on: pointer.on, x: Math.round(pointer.x), y: Math.round(pointer.y) });

/**
 * A live in the 3D workshop, on both sides. It follows `useArduinoLive`, whose
 * stances it shares (follow, control, try, share), and is shorter: there is no
 * simulation, no program, and nothing to press.
 */
export function useDesignLive(w: DesignCourseWorkshop, course: DesignLiveCourse) {
  const stance = ref<LiveStance>('follow');
  const starting = ref(false);
  /** The copy a learner worked on, kept while they follow again. */
  const copy = shallowRef<DesignModel | null>(null);
  /** The live its instructor just ended, whose recording waits for a title. */
  const ended = shallowRef<{ title: string } | null>(null);
  /** Instructor: a learner's model is on show. */
  const showingShare = ref(false);

  const link = useLiveRoom<DesignLive>({
    workshop: 'design',
    locale: () => w.locale.value,
    notify: w.notify,
    onHello(message) {
      if (role.value === 'host') {
        sendStage('open');
        send({ m: 'pause', on: course.recPaused.value });
      } else if (message.stage) {
        openStage(message.stage);
      }
    },
    onMessage: receive,
    onRoom: roomIs,
    onOver(was) {
      // What was taught is not lost: it is offered as a course.
      if (was === 'host' && course.mode.value === 'recording') void course.finishRecording();
      else leave();
    },
  });
  const { role, liveId, title, author, me, messages, room, connected, soundBlocked, send, flush, text } = link;

  function receive(message: FromServer<DesignLive>) {
    switch (message.m) {
      case 'open':
        openStage(message.stage);
        break;
      case 'ev':
        arrived(message.events, message.ack);
        break;
      case 'op':
        applyOp(message.from, message.op);
        break;
      case 'touch':
        relayPeer(message.from, { name: message.name, n: message.n, pointer: message.touch.pointer });
        break;
      case 'share':
        showShare(message.from, message.stage);
        break;
      case 'share-ev':
        shareArrived(message.events, message.ack);
        break;
    }
  }

  // ------------------------------------------------- Owner of what is on show

  /** Given to the recorder: every event it keeps also leaves for the others. */
  function onEvent(event: DesignEvent) {
    if (event.a === 'ui:peer') course.peers.value = { ...course.recorder()?.peers };
    if (role.value) link.queue(event);
  }

  function relayPeer(id: string, peer: DesignPeer | null) {
    course.recorder()?.relay({ t: 0, a: 'ui:peer', p: { id, peer } });
  }

  function sendStage(m: 'open' | 'share') {
    const recorder = course.recorder();
    if (!recorder) return;
    course.capture();
    // The state already holds what was waiting.
    link.dropQueue();
    send({ m, stage: { state: recorder.current } });
  }

  /** Someone changed this model from their workshop. */
  function applyOp(from: string, op: DesignLiveOp) {
    flush();
    if (!course.recPaused.value && !showingShare.value && (role.value === 'host' || stance.value === 'share')) {
      course.capture();
      flush();
      const next = withStep(w.model.value, op.step);
      if (next) {
        w.merge(next, op.step);
        course.capture();
      }
    }
    // Even when nothing changed: they wait for this answer before they send the next step.
    flush(from);
  }

  // ------------------------------------------------------------- Instructor

  async function start(name: string, withVoice: boolean) {
    if (role.value || starting.value || course.mode.value !== 'edit') return;
    starting.value = true;
    ended.value = null;
    try {
      // The microphone first: a live is not announced before its author can speak.
      await course.startRecording(withVoice);
      if ((course.mode.value as DesignCourseMode) !== 'recording') return;
      await link.open(name, course.stream(), () => course.mode.value === 'recording' && !course.recPaused.value);
    } catch (error) {
      link.couldNotStart(error);
    } finally {
      starting.value = false;
    }
  }

  // The recording ends: so does the live.
  watch(course.mode, (mode, before) => {
    if (role.value !== 'host' || before !== 'recording' || mode === 'recording') return;
    ended.value = { title: title.value };
    link.endAsHost();
    reset();
  });
  watch(course.recPaused, (on) => {
    if (role.value !== 'host') return;
    flush();
    send({ m: 'pause', on });
  });

  /** Before the recording ends: the learner's model gives way, so that the course ends on the instructor's. */
  function beforeFinish() {
    if (role.value === 'host') hideShare();
  }

  // -- A learner's model, seen by the instructor

  let shareFrom = '';
  let shareState: DesignCourseState | null = null;
  let ownModel: DesignModel | null = null;
  const personOf = (id: string) => room.value?.people.find(person => person.id === id);

  function showShare(from: string, stage: DesignLiveStage) {
    if (role.value !== 'host' || !course.recorder()) return;
    if (!shareState) ownModel = clone(w.model.value);
    shareFrom = from;
    shareState = stage.state;
    merge = new ModelGuest(stage.state.model);
    showingShare.value = true;
    w.open(stage.state.model);
    course.capture();
    void nextTick(() => w.fit());
  }

  function shareArrived(events: DesignEvent[], ack?: string) {
    if (!shareState || !merge) return;
    showChanges(events, ack);
    for (const event of events) {
      applyDesignEvent(shareState, event);
      if (event.a === 'ui:pointer') {
        const person = personOf(shareFrom);
        relayPeer(shareFrom, { name: person?.user.username ?? '', n: person?.n ?? 1, pointer: event.p });
      }
    }
    course.capture();
    sendStep();
  }

  function hideShare() {
    if (!shareState) return;
    relayPeer(shareFrom, null);
    shareState = null;
    merge = null;
    showingShare.value = false;
    if (ownModel) w.open(ownModel);
    ownModel = null;
    course.capture();
    void nextTick(() => w.fit());
  }

  // ---------------------------------------------------------------- Learner

  let state: DesignCourseState | null = null;
  let merge: ModelGuest | null = null;
  let ticking: ReturnType<typeof setInterval> | null = null;
  const delay = new LiveDelay<DesignEvent>();

  function join(id: string) {
    if (role.value || course.mode.value === 'recording') return;
    // Before the page shows someone else's workshop, so that it knows whose it is.
    role.value = 'guest';
    stance.value = 'follow';
    course.openView();
    link.listen();
    link.enter(id, 'guest');
    ticking ??= setInterval(tick, TICK_MS);
  }

  function openStage(stage: DesignLiveStage) {
    state = stage.state;
    delay.clear();
    if (stance.value === 'follow') follow();
    else if (stance.value === 'control') startControl();
  }

  function arrived(events: DesignEvent[], ack?: string) {
    if (!state) return;
    if (stance.value === 'follow') delay.add(events, ack, performance.now());
    else play(events, ack);
  }

  /** What the owner of the model on screen changed, put together with what is changed here. */
  function showChanges(events: DesignEvent[], ack?: string) {
    const changes = events.filter(isModelEvent);
    if (!merge || (changes.length === 0 && ack === undefined)) return;
    const mine = ack === me.value;
    w.merge(merge.receive(changes, mine, w.model.value));
    if (!mine) for (const change of changes) w.patchHistory(change.p);
  }

  function play(events: DesignEvent[], ack?: string) {
    if (!state) return;
    for (const event of events) {
      applyDesignEvent(state, event);
      if (stance.value === 'follow') course.showEvent(event, state);
    }
    if (stance.value === 'control') {
      showChanges(events, ack);
      sendStep();
    }
    // Each one keeps their own view and selection: only the pointer shows.
    if (stance.value === 'control' || stance.value === 'share') course.showPointer(state.ui.pointer);
    showPeers();
  }

  /** The others' pointers: one does not see one's own twice. */
  function showPeers() {
    const shown = stance.value === 'try' ? {} : state?.ui.peers ?? {};
    course.peers.value = Object.fromEntries(Object.entries(shown).filter(([id]) => id !== me.value));
  }

  function catchUp() {
    for (const item of delay.takeAll()) play(item.events, item.ack);
  }

  function tick() {
    const now = performance.now();
    for (let item = delay.next(now); item; item = delay.next(now)) play(item.events, item.ack);
  }

  /** The workshop shows the instructor's again. */
  function follow() {
    merge = null;
    stance.value = 'follow';
    if (!state) return;
    course.mode.value = 'watch';
    w.open(state.model);
    course.showState(state);
    showPeers();
  }

  /** The workshop is worked in: the tools and the gestures shown are the learner's own. */
  function ownTools() {
    w.selection.value = [];
    w.tool.value = 'move';
    w.ruler.value = null;
    w.draft.value = null;
  }

  function startControl() {
    if (!state) return;
    leaveCopy();
    catchUp();
    w.open(state.model);
    ownTools();
    merge = new ModelGuest(state.model);
    stance.value = 'control';
    course.mode.value = 'try';
    course.showPointer(state.ui.pointer);
    showPeers();
  }

  /** A learner tries on their own: a new copy of what is shown, or the one they left. */
  function tryAlone(resume = false) {
    if (stance.value !== 'follow' || !state) return;
    if (!me.value) {
      w.notify(text('Connectez-vous pour essayer', 'Sign in to try'), undefined, 'warning');
      return;
    }
    catchUp();
    workAlone(clone(resume && copy.value ? copy.value : state.model));
  }

  function workAlone(model: DesignModel) {
    course.showPointer(null);
    stance.value = 'try';
    course.mode.value = 'try';
    w.open(model);
    ownTools();
    showPeers();
  }

  /** Puts the learner's copy aside, to find it again. */
  function leaveCopy() {
    if (stance.value === 'share') endShare();
    if (stance.value === 'try') copy.value = clone(w.model.value);
  }

  function backToLive() {
    if (stance.value !== 'try') return;
    leaveCopy();
    follow();
  }

  // -- Sharing one's model

  let shareTimer: ReturnType<typeof setInterval> | null = null;
  let shareConfirmed = false;

  function acceptShare(model: DesignModel) {
    if (role.value !== 'guest' || stance.value === 'share') return;
    if (stance.value !== 'try') workAlone(clone(model));
    link.dropQueue();
    const recorder = new DesignRecorder({
      model: w.model.value, locale: w.locale.value, now: () => performance.now(), onEvent,
      ui: { selection: w.selection.value.slice(), camera: w.camera(), tool: w.tool.value },
    });
    recorder.start();
    course.attachRecorder(recorder);
    stance.value = 'share';
    shareConfirmed = false;
    sendStage('share');
    shareTimer = setInterval(() => recorder.tick(), 200);
    void nextTick(() => w.fit());
  }

  /** The model stays theirs: they go on alone with it. */
  function endShare() {
    if (stance.value !== 'share') return;
    if (shareTimer) clearInterval(shareTimer);
    shareTimer = null;
    course.attachRecorder(null);
    course.showPointer(null);
    stance.value = 'try';
    showPeers();
  }

  function stopSharing() {
    send({ m: 'share-stop' });
    endShare();
  }

  // ------------------------------------------------------------ Both sides

  function roomIs(next: LiveRoomView) {
    if (role.value === 'host') {
      if (shareState && next.sharing !== shareFrom) hideShare();
      // Whoever no longer takes part has no pointer.
      for (const id of Object.keys(course.peers.value)) {
        if (id !== next.sharing && !next.people.some(person => person.id === id && person.control)) relayPeer(id, null);
      }
      return;
    }
    const myself = next.people.find(person => person.id === me.value);
    if (myself?.control && stance.value !== 'control') {
      startControl();
      if (stance.value as LiveStance === 'control') {
        w.notify(text('Vous avez la main', 'You have control'), text('Vous modifiez le modèle de l’instructeur avec lui.', 'You are changing the instructor’s model together.'));
      }
    } else if (!myself?.control && stance.value === 'control') {
      follow();
      w.notify(text('Vous n’avez plus la main', 'You no longer have control'), undefined, 'warning');
    }
    if (stance.value === 'share') {
      if (next.sharing === me.value) shareConfirmed = true;
      else if (shareConfirmed) endShare();
    }
  }

  /** The model on screen is someone else's: what is changed in it goes to them. */
  const remote = computed(() => stance.value === 'control' || showingShare.value);

  function sendStep() {
    if (!merge || !remote.value) return;
    const step: ModelPatch | null = merge.next(w.model.value);
    if (step) send({ m: 'op', op: { k: 'step', step } });
  }
  watch(w.model, sendStep, { deep: true });

  let touch: DesignPointer | null = null;
  let touchTimer: ReturnType<typeof setTimeout> | null = null;
  function touched(pointer: DesignPointer | null) {
    if (role.value !== 'guest' || stance.value !== 'control') return;
    touch = pointer;
    touchTimer ??= setTimeout(() => {
      touchTimer = null;
      if (stance.value === 'control') send({ m: 'touch', touch: { pointer: touch && roundPointer(touch) } });
    }, TOUCH_MS);
  }

  function reset() {
    link.reset();
    stance.value = 'follow';
    copy.value = null;
    course.peers.value = {};
    delay.clear();
    state = null;
    merge = null;
    if (ticking) clearInterval(ticking);
    ticking = null;
  }

  /** A learner leaves the live and finds their own model again. */
  function leave() {
    if (role.value !== 'guest') return;
    if (stance.value === 'share') endShare();
    link.silence();
    link.disconnect();
    reset();
    course.closeView();
  }

  function dispose() {
    if (role.value === 'guest') leave();
    link.silence();
    link.disconnect();
    reset();
  }

  return {
    role, liveId, title, author, me, messages, room, stance, connected, starting, soundBlocked, copy, showingShare, remote, ended,
    start,
    join,
    leave,
    ...link.actions,
    acceptShare,
    stopSharing,
    tryAlone,
    backToLive,
    // For useDesignCourse
    onEvent,
    beforeFinish,
    touched,
    dispose,
  };
}
