import type { Ref } from 'vue';
import type { ArduinoMontage } from '~/types/arduino';
import { CourseRecorder } from '~/lib/arduino/course/recorder';
import { applyCircuitPatch, applyEvent, clone, diffCircuit, diffText } from '~/lib/arduino/course/state';
import type { CourseEvent, CoursePeer, CoursePointer, CourseProgram, CourseState } from '~/lib/arduino/course/types';
import { applyStep, dropLooseWires, MontageGuest, MontageOwner } from '~/lib/arduino/live/merge';
import { recentPrograms } from '~/lib/arduino/live/protocol';
import type { ArduinoLive, FromServer, LiveOp, LiveRoomView, LiveStage } from '~/lib/arduino/live/protocol';
import { LiveDelay } from '~/lib/arduino/live/delay';
import { montageOk } from '~/lib/arduino/live/check';
import type { Slide } from '~/lib/slides/format';
import type { LiveStance } from './useLiveRoom';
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
 *
 * The connection, the people, the questions and the voice are in `useLiveRoom`,
 * shared with the 3D workshop (`useDesignLive`).
 */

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
  /** A slide of the instructor's, to be shown when an event names it. */
  addSlide: (slide: Slide) => void;
  showState: (state: CourseState) => void;
  showEvent: (event: CourseEvent, state: CourseState) => void;
  showGestures: (ui: CourseState['ui'] | null) => void;
  drawSim: (sim: CourseState['sim'], clock: { epoch: number; cycles: number } | null) => void;
  /** Which tools there are: none on a small screen. */
  small: () => boolean;
  /** Puts the visitor's own montage aside and shows someone else's workshop. */
  openView: (title: string) => void;
  closeView: () => void;
}

const TICK_MS = 33;
const TOUCH_MS = 50;
const CYCLES_PER_MILLI = 16_000;

const isMontageEvent = (event: CourseEvent) => event.a === 'circuit' || event.a === 'code' || event.a === 'blocks';

/** Where a simulation seen from far is: its last report, then real time. */
class FarClock {
  private epoch = 0;
  private cycles = 0;
  private at = 0;
  /** Stopped at a line, until the next report. */
  private held = false;

  saw(event: CourseEvent) {
    if (event.a === 'sim:start') this.set(0, 0);
    else if (event.a === 'sim:reset') this.set(this.epoch + 1, 0);
    else if (event.a === 'sim:clock') this.set(event.e, event.c, event.h === 1);
  }

  private set(epoch: number, cycles: number, held = false) {
    this.held = held;
    this.epoch = epoch;
    this.cycles = cycles;
    this.at = performance.now();
  }

  get now() {
    if (this.held) return { epoch: this.epoch, cycles: this.cycles };
    return { epoch: this.epoch, cycles: Math.round(this.cycles + Math.min(600, performance.now() - this.at) * CYCLES_PER_MILLI) };
  }
}

export function useArduinoLive(w: CourseWorkshop, course: LiveCourse) {
  const fr = () => w.locale.value === 'fr';
  const say = (french: string, english: string) => (fr() ? french : english);

  const stance = ref<LiveStance>('follow');
  const starting = ref(false);
  /** The copy a learner worked on, kept while they follow again. */
  const copy = shallowRef<ArduinoMontage | null>(null);
  /** The same, kept in this browser. */
  const kept = useLiveCopy<ArduinoMontage>('arduino', montageOk);
  /** The live its instructor just ended, whose recording waits for a title. */
  const ended = shallowRef<{ title: string } | null>(null);
  /** Instructor: a learner's montage is on show. */
  const showingShare = ref(false);

  const link = useLiveRoom<ArduinoLive>({
    workshop: 'arduino',
    locale: () => w.locale.value,
    notify: w.notify,
    onHello(message) {
      if (role.value === 'host') {
        sendStage('open');
        send({ m: 'pause', on: course.recPaused.value });
      } else if (message.stage) {
        // The account may not have been known yet when the live was opened.
        if (message.you && liveId.value && stance.value === 'follow') copy.value ??= kept.of(liveId.value, message.you);
        openStage(message.stage, message.room);
      }
    },
    onMessage: receive,
    onRoom: roomIs,
    onRefused: refused,
    onMissed() {
      if (role.value === 'host') sendStage('open');
      else if (stance.value === 'share') sendStage('share');
    },
    small: course.small,
    onOver(was) {
      // What was taught is not lost: it is offered as a course.
      if (was === 'host' && course.mode.value === 'recording') void course.finishRecording();
      else leave();
    },
  });
  const { role, liveId, title, author, me, messages, room, connected, soundBlocked, waiting, send, flush } = link;

  function receive(message: FromServer) {
    switch (message.m) {
      case 'open':
        openStage(message.stage);
        break;
      case 'prog':
        programs[message.id] = message.program;
        break;
      case 'slide':
        course.addSlide(message.slide);
        break;
      case 'ev':
        arrived(message.events, message.ack);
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
    }
  }

  // ------------------------------------------------- Owner of what is on show

  let owner = new MontageOwner();
  let edits = 0;

  /** Given to the recorder: every event it keeps also leaves for the others. */
  const recorderHooks = {
    onEvent(event: CourseEvent) {
      if (event.a === 'ui:peer') course.peers.value = { ...course.recorder()?.peers };
      if (!role.value) return;
      owner.saw(event);
      if (event.a === 'code') edits++;
      link.queue(event);
    },
    onProgram(id: string, program: CourseProgram) {
      if (!role.value) return;
      flush();
      send({ m: 'prog', id, program });
    },
    onSlide(slide: Slide) {
      if (role.value !== 'host') return;
      flush();
      send({ m: 'slide', slide });
    },
  };

  function sendStage(m: 'open' | 'share') {
    const recorder = course.recorder();
    if (!recorder) return;
    course.capture();
    // The state already holds what was waiting.
    link.dropQueue();
    const { state, programs, slides } = recorder.current;
    const shown = slides[state.ui.desk?.slide?.id ?? ''];
    send({ m, stage: { state, programs: recentPrograms(programs, state), rev: edits, ...(shown ? { slides: [shown] } : {}) } });
  }

  let stageTimer: ReturnType<typeof setTimeout> | null = null;
  let stageTold = false;

  /** The room could not take what was sent: say it, and do not stay waiting for an answer. */
  function refused(what: 'open' | 'share' | 'op') {
    if (what === 'op') {
      if (!merge) return;
      const lost = merge.pending(w.montage.value);
      showMontage(merge.refused());
      if (lost) w.notify(say('Changement refusé', 'Change refused'), say('Il est trop gros pour un live : il a été retiré de votre écran.', 'It is too big for a live: it was taken off your screen.'), 'error');
      return;
    }
    if (what === 'share') {
      endShare();
      w.notify(say('Partage impossible', 'Cannot share'), say('Votre circuit est trop gros pour un live.', 'Your circuit is too big for a live.'), 'error');
      return;
    }
    if (!stageTold) {
      w.notify(say('Personne ne voit votre live', 'Nobody sees your live'), say('Votre atelier est trop gros. Raccourcissez le programme : le live s’ouvrira tout seul.', 'Your workshop is too big. Shorten the program: the live will open by itself.'), 'error');
    }
    stageTold = true;
    stageTimer ??= setTimeout(() => {
      stageTimer = null;
      if (role.value === 'host' && connected.value) sendStage('open');
    }, 5000);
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
    // A button let go of counts even during a pause: nobody else would do it.
    if (allowed || (op.k === 'press' && !op.down && !showingShare.value && role.value === 'host')) w.act(op);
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

  async function start(name: string, withVoice: boolean, planned?: string) {
    if (role.value || starting.value || course.mode.value !== 'edit') return;
    starting.value = true;
    ended.value = null;
    try {
      // The microphone first: a live is not announced before its author can speak.
      await course.startRecording(withVoice);
      if ((course.mode.value as CourseMode) !== 'recording') return;
      await link.open(name, course.stream(), () => course.mode.value === 'recording' && !course.recPaused.value, planned);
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
  const delay = new LiveDelay<CourseEvent>();
  let merge: MontageGuest | null = null;
  let ticking: ReturnType<typeof setInterval> | null = null;
  const clock = new FarClock();

  function join(id: string) {
    if (role.value || course.mode.value === 'recording') return;
    // Before the page shows someone else's workshop, so that it knows whose it is.
    role.value = 'guest';
    stance.value = 'follow';
    course.openView('');
    copy.value = kept.of(id);
    w.getRuntime().setSoundSource('course');
    link.listen();
    link.enter(id, 'guest');
    startTicking();
  }

  function openStage(stage: LiveStage, people = room.value) {
    const before = state;
    state = stage.state;
    programs = stage.programs;
    rev = stage.rev;
    for (const slide of stage.slides ?? []) course.addSlide(slide);
    delay.clear();
    course.setPrograms(programs);
    if (stance.value === 'follow') follow();
    else if (stance.value === 'control') {
      if (merge && before && people?.people.some(person => person.id === me.value && person.control)) resumeControl(before);
      else keepUnsent();
    }
  }

  /** The connection came back, theirs or the instructor's: what was done meanwhile is placed on the montage as it is now. */
  function resumeControl(before: CourseState) {
    if (!state || !merge) return;
    const patch = diffCircuit(before.montage, state.montage);
    showMontage(merge.rejoin(state.montage, rev, w.montage.value));
    if (patch) w.patchHistory(patch);
    w.setSerial(state.out ?? '');
    course.showEvent({ t: 0, a: 'compile', p: state.compile }, state);
    showPeers();
    sendStep();
  }

  /** Control is lost with changes the instructor never received: they become the learner's copy. */
  function keepUnsent() {
    if (stance.value !== 'control' || !liveId.value || !merge?.pending(w.montage.value)) return;
    merge = null;
    if (kept.of(liveId.value)) {
      // Another copy is kept already: it holds more than a few seconds of work.
      w.notify(say('Vos derniers changements ne sont pas arrivés', 'Your last changes did not arrive'), say('La connexion a été coupée : il faut les refaire.', 'The connection was cut: they have to be made again.'), 'warning');
      return;
    }
    copy.value = clone(w.montage.value);
    kept.keep(liveId.value, title.value, copy.value);
    w.notify(say('Vos derniers changements ne sont pas arrivés', 'Your last changes did not arrive'), say('Ils sont gardés : « Reprendre ma copie » les rouvre.', 'They are kept: “Back to my copy” opens them.'), 'warning');
  }

  function arrived(events: CourseEvent[], ack?: string) {
    if (!state) return;
    if (stance.value !== 'follow') return play(events, ack);
    delay.add(events, ack, performance.now());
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
    else if (event.a === 'ui:desk') {
      // Of the panels, only the slide is the instructor's: beside the workbench, not over it.
      const { slide, slideVars } = event.p;
      if (slide !== undefined) w.desk.slide = slide && { ...slide, large: false };
      if (slideVars) w.desk.slideVars = slideVars;
    }
    else if (event.a !== 'code:top' && event.a !== 'ui:tab' && event.a !== 'ui:select' && event.a !== 'ui:view') course.showEvent(event, state);
  }

  /** The others' pointers: one does not see one's own twice. */
  function showPeers() {
    const shown = stance.value === 'try' ? {} : { ...state?.ui.peers };
    if (me.value) Reflect.deleteProperty(shown, me.value);
    course.peers.value = shown;
  }

  function catchUp() {
    for (const item of delay.takeAll()) play(item.events, item.ack);
  }

  function tick() {
    if (role.value === 'host') {
      if (shareState) course.drawSim(shareState.sim, shareClock.now);
      return;
    }
    const now = performance.now();
    for (let item = delay.next(now); item; item = delay.next(now)) play(item.events, item.ack);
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
    const back = resume ? copy.value : null;
    workAlone(clone(back ?? state.montage), back !== null);
  }

  /** The copy as it was taken: unchanged, there is nothing to keep. */
  let copied = '';

  function workAlone(montage: ArduinoMontage, resumed = false) {
    copied = resumed ? '' : JSON.stringify(montage);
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

  function keepCopy() {
    if (role.value !== 'guest' || (stance.value !== 'try' && stance.value !== 'share') || !liveId.value) return;
    if (JSON.stringify(w.montage.value) !== copied) kept.keep(liveId.value, title.value, w.montage.value);
  }
  watchDebounced(w.montage, keepCopy, { deep: true, debounce: 400 });
  useEventListener('pagehide', keepCopy);

  /** The copy on screen was saved elsewhere: only what follows is worth keeping. */
  function copySaved() {
    copied = JSON.stringify(w.montage.value);
    if (liveId.value) kept.forget(liveId.value);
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
    link.dropQueue();
    const recorder = new CourseRecorder({ montage: w.montage.value, locale: w.locale.value, now: () => performance.now(), ...recorderHooks });
    recorder.start();
    course.attachRecorder(recorder);
    stance.value = 'share';
    shareConfirmed = false;
    sendStage('share');
    shareTimer = setInterval(() => recorder.tick(), 200);
    void nextTick(() => w.workbench()?.fitToScreen());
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
      w.notify(say('Vous avez la main', 'You have control'), say('Vous modifiez le circuit de l’instructeur avec lui.', 'You are changing the instructor’s circuit together.'));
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
    link.reset();
    if (stageTimer) clearTimeout(stageTimer);
    stageTimer = null;
    stageTold = false;
    copied = '';
    stance.value = 'follow';
    copy.value = null;
    course.peers.value = {};
    owner = new MontageOwner();
    edits = 0;
    delay.clear();
    state = null;
    merge = null;
    programs = {};
    stopTicking();
  }

  /** A learner leaves the live and finds their own montage again. */
  function leave() {
    if (role.value !== 'guest') return;
    if (stance.value === 'share') endShare();
    keepCopy();
    keepUnsent();
    w.stopSimulation();
    link.silence();
    link.disconnect();
    course.setPrograms({});
    course.drawSim(null, null);
    reset();
    course.closeView();
    kept.offer();
  }

  function dispose() {
    if (role.value === 'guest') leave();
    link.silence();
    link.disconnect();
    reset();
  }

  return {
    role, liveId, title, author, me, messages, room, stance, connected, starting, soundBlocked, waiting, copy, kept, showingShare, remote, ended,
    start,
    join,
    leave,
    ...link.actions,
    acceptShare,
    stopSharing,
    tryAlone,
    backToLive,
    copySaved,
    // For useArduinoCourse
    recorderHooks,
    beforeFinish,
    forward,
    touched,
    dispose,
  };
}
