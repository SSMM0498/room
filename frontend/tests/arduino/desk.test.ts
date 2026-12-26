import { describe, expect, it } from 'vitest';
import { cleanDesk, DEFAULT_DESK, deskOk } from '~/lib/arduino/course/desk';
import { recordingProblem } from '~/lib/arduino/course/check';
import { describeIntent } from '~/lib/arduino/course/intents';
import { CourseRecorder } from '~/lib/arduino/course/recorder';
import { clone, stateAt } from '~/lib/arduino/course/state';
import type { CourseDesk } from '~/lib/arduino/course/types';

function record() {
  let now = 0;
  const desk: CourseDesk = clone(DEFAULT_DESK);
  const recorder = new CourseRecorder({ montage: { format: 1, parts: [], wires: [], code: { mode: 'text', text: '' } }, ui: { desk: clone(desk) }, locale: 'fr', now: () => now });
  recorder.start();
  return {
    recorder,
    at(t: number, change: Partial<CourseDesk>) {
      now = t;
      recorder.setDesk(Object.assign(desk, change));
    },
    end(t: number) {
      now = t;
      return recorder.finish();
    },
  };
}

describe('the panels in a course', () => {
  it('are found again at any instant', () => {
    const r = record();
    r.at(100, { font: 18 });
    r.at(200, { input: 'a' });
    r.at(210, { input: 'ab' });
    r.at(300, { input: '', auto: false, out: 12 });
    r.at(400, { find: { text: 'led', regex: false, word: false, case: true } });
    r.at(500, { palette: 'serv', tray: true });
    r.at(25_000, { find: null });
    const course = r.end(30_000);
    const desk = (t: number) => stateAt(course, t).state.ui.desk!;
    expect(desk(0)).toEqual(DEFAULT_DESK);
    expect(desk(205).input).toBe('a');
    expect(desk(450)).toMatchObject({ font: 18, input: '', auto: false, out: 12, find: { text: 'led' } });
    expect(desk(29_000)).toMatchObject({ palette: 'serv', tray: true, find: null });
    expect(recordingProblem(course)).toBeNull();
  });

  it('do not fill the course with scrolling, and keep where it ends', () => {
    const r = record();
    for (let t = 0; t < 1000; t += 10) r.at(t, { problems: t });
    const course = r.end(1000);
    expect(course.events.length).toBeLessThan(15);
    expect(stateAt(course, 1000).state.ui.desk!.problems).toBe(990);
  });

  it('are checked: anyone may have written the file', () => {
    expect(deskOk({ font: 15, input: 'x' })).toBe(true);
    for (const bad of [{ font: 900 }, { input: 'x'.repeat(5000) }, { unknown: 1 }, { find: { text: 1 } }, null, []]) expect(deskOk(bad)).toBe(false);
    expect(cleanDesk({ font: 900, auto: false, __proto__: { tray: true } })).toEqual({ auto: false });
  });

  it('names the launches and the stops', () => {
    expect(describeIntent('run', 'fr', false)).toEqual({ label: 'Lancer', keys: ['Ctrl', 'Entrée'] });
    expect(describeIntent('stopped', 'fr', false)!.label).toBe('Simulation arrêtée');
  });
});
