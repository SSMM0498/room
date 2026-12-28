import { describe, expect, it } from 'vitest';
import type { PublicUser } from '#shared/types/school';
import { cleanDesk, DEFAULT_DESK, deskOk } from '~/lib/arduino/course/desk';
import { recordingProblem } from '~/lib/arduino/course/check';
import { assembleDraft, type DraftHead } from '~/lib/arduino/course/drafts';
import { CourseRecorder } from '~/lib/arduino/course/recorder';
import { replaceChapter } from '~/lib/arduino/course/retake';
import { clone, initialCourseState, stateAt } from '~/lib/arduino/course/state';
import type { CourseDesk, CourseRecording } from '~/lib/arduino/course/types';
import type { FromServer } from '~/lib/arduino/live/protocol';
import { type Slide, slideId } from '~/lib/slides/format';
import { cutRecording } from '../../server/utils/catalog';
import { LiveRoom } from '../../server/utils/live-room';
import { preSort, preSortChange, tutorialInput } from '../../server/utils/presort';
import { summarizeRecording } from '../../server/utils/recording-summary';

const make = (title: string, html = `<h2>${title}</h2>`): Slide => {
  const slide = { title, html, css: '' };
  return { id: slideId(slide), ...slide };
};
const ohm = make('La loi d’Ohm', '<h2>La loi d’Ohm</h2><input type="range" name="R" min="100" max="900"><p data-step="1">I = U / R</p>');
const water = make('L’eau');
const picture = make('Photo', '<img src="data:image/png;base64,AAAA">');
const deck = [ohm, water, picture];
const montage = { format: 1 as const, parts: [], wires: [], code: { mode: 'text' as const, text: '' } };

function record(start: Partial<CourseDesk> = {}) {
  let now = 0;
  const shown: string[] = [];
  const desk: CourseDesk = { ...clone(DEFAULT_DESK), ...start };
  const recorder = new CourseRecorder({
    montage, ui: { desk: clone(desk) }, locale: 'fr', now: () => now, slide: id => deck.find(slide => slide.id === id), onSlide: slide => shown.push(slide.id),
  });
  recorder.start();
  return {
    recorder, shown,
    at(t: number, change: Partial<CourseDesk>) {
      now = t;
      recorder.setDesk(Object.assign(desk, change));
    },
    chapter(t: number) {
      now = t;
      recorder.addChapter('Suite');
    },
    end(t: number): CourseRecording {
      now = t;
      return JSON.parse(JSON.stringify(recorder.finish())) as CourseRecording;
    },
  };
}
const show = (slide: Slide, step = 0, large = true) => ({ slide: { id: slide.id, step, large }, slideVars: {} });

describe('the slides of a course', () => {
  it('are found again at any instant, with their step, their size and their settings', () => {
    const r = record(show(water));
    r.at(1000, show(ohm));
    r.at(2000, show(ohm, 1));
    r.at(3000, { slideVars: { R: 300 } });
    r.at(3010, { slideVars: { R: 450 } });
    r.at(3200, {});
    r.at(4000, show(ohm, 1, false));
    r.at(25_000, { slide: null });
    r.at(26_000, show(ohm));
    const course = r.end(30_000);
    const at = (t: number) => { const { slide, slideVars } = stateAt(course, t).state.ui.desk!; return [slide && deck.find(one => one.id === slide.id)?.title, slide?.step, slide?.large, slideVars]; };
    expect(at(0)).toEqual(['L’eau', 0, true, {}]);
    expect(at(1500)).toEqual(['La loi d’Ohm', 0, true, {}]);
    expect(at(2500)).toEqual(['La loi d’Ohm', 1, true, {}]);
    expect(at(3900)).toEqual(['La loi d’Ohm', 1, true, { R: 450 }]);
    expect(at(5000)).toEqual(['La loi d’Ohm', 1, false, {}]);
    expect(at(25_500)[0]).toBeNull();
    // Each is kept once, and announced each time it comes: someone may have joined since.
    expect(Object.keys(course.slides!)).toEqual([water.id, ohm.id]);
    expect(r.shown).toEqual([water.id, ohm.id, ohm.id]);
    expect(recordingProblem(course)).toBeNull();
  });

  it('are not there when none was shown', () => {
    const r = record();
    r.at(100, { font: 20 });
    expect('slides' in r.end(1000)).toBe(false);
  });

  it('are checked before anyone receives them', () => {
    const r = record(show(ohm));
    const course = r.end(1000);
    const trapped = (html: string) => recordingProblem({ ...course, slides: { [ohm.id]: { ...ohm, html } } });
    expect(trapped('<p>ok</p>')).toBeNull();
    expect(trapped('<img src=x onerror=alert(1)>')).toBe('bad-slides');
    expect(trapped('<p style="background:url(https://x.example/a)">a</p>')).toBe('bad-slides');
    expect(recordingProblem({ ...course, slides: [] })).toBe('bad-slides');
    for (const bad of [{ slide: { id: ohm.id, step: -1, large: true } }, { slide: { id: '../x', step: 0, large: true } }, { slideVars: { 'a b': 1 } }, { slideVars: { a: { b: 1 } } }]) expect(deskOk(bad)).toBe(false);
    expect(cleanDesk({ slide: 'x', slideVars: 3, font: 12 })).toEqual({ font: 12 });
  });

  it('leave with the chapter that showed them, and come with the new one', () => {
    const r = record();
    r.chapter(0);
    r.at(500, show(water));
    r.at(1500, { slide: null });
    r.chapter(2000);
    r.at(2500, show(ohm));
    const course = r.end(4000);
    const take = record();
    take.at(400, show(picture));
    const { recording } = replaceChapter(course, 0, take.end(1000), { course: null, take: null });
    expect(new Set(Object.keys(recording.slides!))).toEqual(new Set([picture.id, ohm.id]));
    expect(stateAt(recording, 900).state.ui.desk!.slide!.id).toBe(picture.id);
    // The next chapter began without a slide.
    expect(stateAt(recording, 1100).state.ui.desk!.slide).toBeNull();
    expect(stateAt(recording, 1600).state.ui.desk!.slide!.id).toBe(ohm.id);
    expect(recordingProblem(recording)).toBeNull();
  });

  it('do not leave the server past the free part of a course', () => {
    const r = record();
    r.at(500, show(water));
    r.at(3000, show(ohm));
    const course = r.end(4000);
    expect(Object.keys((cutRecording(course as never, 2000) as CourseRecording).slides!)).toEqual([water.id]);
    expect((cutRecording(course as never, 100) as CourseRecording).slides).toBeUndefined();
  });

  it('are in the copy kept while one records', () => {
    const head = { id: 'r', workshop: 'arduino', savedAt: 0, duration: 2000, chapters: [], parts: 2, soundUntil: 0, soundType: '', retake: null, live: false } as DraftHead;
    const part = { draft: 'r', events: [], snapshots: [], programs: {}, sound: [] };
    const draft = assembleDraft(head, [
      { ...part, n: 0, base: { kind: 'room-arduino-course', initial: {} }, slides: { [ohm.id]: ohm } }, { ...part, n: 1, slides: { [water.id]: water } },
    ])!;
    expect(Object.keys(draft.recording.slides!)).toEqual([ohm.id, water.id]);
  });
});

describe('the publication of a course with slides', () => {
  const OLD = '2020-01-01 00:00:00.000Z';
  const base = { title: 'La loi d’Ohm', description: 'Comprendre la loi d’Ohm pas à pas', duration: 60_000, parts: [], chapters: [], checkpoints: [] };
  const summary = (slide: Slide) => {
    deck.push(slide);
    return summarizeRecording(record(show(slide)).end(1000)).slides;
  };

  it('reads what they say', () => {
    expect(summary(ohm)).toMatchObject({ count: 1, pictures: [] });
    expect(summary(ohm).text).toContain('I = U / R');
    expect(preSort(tutorialInput({ ...base, slides: summary(ohm) }, OLD)).verdict).toBe('publish');
    expect(preSort(tutorialInput({ ...base, slides: summary(make('Pub', '<p>Venez sur www.example.com</p>')) }, OLD)).reasons).toEqual(['contains-links']);
    expect(preSort(tutorialInput({ ...base, slides: summary(make('Pub', '<p title="casino">x</p>')) }, OLD)).verdict).toBe('refuse');
  });

  it('has an administrator look at their images, once', async () => {
    const slides = summary(picture);
    expect(preSort(tutorialInput({ ...base, slides }, OLD))).toEqual({ verdict: 'review', reasons: ['slides-with-images'] });
    const seen = { ...base, slides: { ...slides, seen: slides.pictures } };
    expect(preSort(tutorialInput(seen, OLD)).verdict).toBe('publish');
    const other = { ...base, slides: { ...summary(make('Autre', '<img src="data:image/png;base64,BBBB">')), seen: slides.pictures } };
    expect((await preSortChange(tutorialInput(seen, OLD), tutorialInput(other, OLD))).verdict).toBe('review');
  });
});

describe('the slides of a live', () => {
  const person = (id: string): PublicUser => ({ id, username: id, name: '', face: { color: 'slate', eyes: 'calm', mouth: 'flat' }, bio: '' });
  const browser = (user: PublicUser | null) => ({
    user, got: [] as FromServer[],
    send(data: string | Uint8Array) { if (typeof data === 'string') this.got.push(JSON.parse(data) as FromServer); },
    close() { /* the room lets it go */ },
  });

  it('reach those who follow and those who join, checked', () => {
    const room = new LiveRoom({ id: 'l', title: 'T', author: person('host'), onEnd: () => {} });
    const host = browser(person('host'));
    room.join(host, true);
    const say = (message: object, from = host) => room.receive(from, JSON.stringify(message));
    say({ m: 'open', stage: { state: initialCourseState(montage), programs: {}, rev: 0 } });
    const learner = browser(person('ana'));
    room.join(learner);

    say({ m: 'slide', slide: ohm });
    say({ m: 'ev', events: [{ t: 1, a: 'ui:desk', p: show(ohm) }] });
    say({ m: 'slide', slide: { ...water, html: '<script>alert(1)</script>' } });
    say({ m: 'slide', slide: water }, learner);
    expect(learner.got.filter(message => message.m === 'slide')).toEqual([{ m: 'slide', slide: ohm }]);

    const late = browser(null);
    room.join(late);
    const hello = late.got.find(message => message.m === 'hello')!;
    expect(hello.stage!.slides).toEqual([ohm]);
    expect(hello.stage!.state.ui.desk!.slide!.id).toBe(ohm.id);

    say({ m: 'slide', slide: water });
    say({ m: 'slide', slide: picture });
    const last = browser(null);
    room.join(last);
    expect(last.got.find(message => message.m === 'hello')!.stage!.slides!.map(slide => slide.id)).toEqual([water.id, picture.id]);
  });
});
