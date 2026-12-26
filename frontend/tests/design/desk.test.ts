import { describe, expect, it } from 'vitest';
import { emptyModel } from '../../app/lib/design/model';
import { cleanDesignDesk, DEFAULT_DESIGN_DESK, type DesignDesk, designDeskOk } from '../../app/lib/design/course/desk';
import { checkDesignRecording, designEventOk, designUiOk } from '../../app/lib/design/course/check';
import { checkDesignStage } from '../../app/lib/design/live/check';
import { DesignRecorder } from '../../app/lib/design/course/recorder';
import { replaceDesignChapter } from '../../app/lib/design/course/retake';
import { clone, designStateAt } from '../../app/lib/design/course/state';

function record(start: Partial<DesignDesk> = {}) {
  let now = 0;
  const desk: DesignDesk = { ...clone(DEFAULT_DESIGN_DESK), ...start };
  const recorder = new DesignRecorder({ model: emptyModel(), ui: { desk: clone(desk) }, locale: 'fr', now: () => now });
  recorder.start();
  return {
    recorder,
    at(t: number, change: Partial<DesignDesk>) {
      now = t;
      recorder.setDesk(Object.assign(desk, change));
    },
    chapter(t: number) {
      now = t;
      recorder.addChapter('Chapitre');
    },
    end(t: number) {
      now = t;
      return recorder.finish();
    },
  };
}
const sketch = { points: [[0, 0], [10, 0], [5, 8, 1]], picked: 1, drawing: false, refused: false, view: { x: 5, y: 4, half: 8 } } as DesignDesk['sketch'];

describe('the panels of the 3D workshop in a course', () => {
  it('start as they were, and are found again at any instant', () => {
    const r = record({ foldObjects: true });
    r.at(100, { foldObjects: false, tray: true });
    r.at(200, { snap: '0.5', hole: true });
    r.at(300, { sketch });
    r.at(310, { sketch: null });
    r.at(25_000, { foldProps: true });
    const course = r.end(30_000);
    const desk = (t: number) => designStateAt(course, t).state.ui.desk!;
    expect(desk(0)).toEqual({ ...DEFAULT_DESIGN_DESK, foldObjects: true });
    expect(desk(250)).toMatchObject({ foldObjects: false, tray: true, snap: '0.5', hole: true });
    expect(desk(305).sketch).toEqual(sketch);
    expect(desk(320).sketch).toBeNull();
    expect(desk(29_000).foldProps).toBe(true);
    expect(checkDesignRecording(JSON.parse(JSON.stringify(course)), course.duration)).not.toHaveProperty('problem');
  });

  it('do not fill the course with scrolling, and keep where it ends', () => {
    const r = record();
    for (let t = 0; t < 1000; t += 10) r.at(t, { trayTop: t });
    const course = r.end(1000);
    expect(course.events.length).toBeLessThan(20);
    expect(designStateAt(course, 1000).state.ui.desk!.trayTop).toBe(990);
  });

  it('are checked: anyone may have written the file, or the live', () => {
    expect(designDeskOk({ hole: true, sketch })).toBe(true);
    for (const bad of [{ snap: '7' }, { unknown: 1 }, { tray: 1 }, { sketch: { ...sketch, points: [[0]] } }, { sketch: { ...sketch, view: null } }, null, []]) {
      expect(designDeskOk(bad)).toBe(false);
      expect(designEventOk({ t: 0, a: 'ui:desk', p: bad })).toBe(false);
    }
    expect(cleanDesignDesk({ snap: '7', hole: true })).toEqual({ hole: true });
    const ui = { selection: [], camera: null, tool: 'move', pointer: null };
    expect(designUiOk(ui)).toBe(true);
    expect(designUiOk({ ...ui, desk: { tray: 2 } })).toBe(false);
    expect(checkDesignStage({ state: { model: emptyModel(), ui: { ...ui, desk: { foldProps: true } } } })!.state.ui.desk).toEqual({ foldProps: true });
  });

  it('are put back where a chapter recorded again ends in another way', () => {
    const r = record();
    r.chapter(1000);
    r.chapter(3000);
    const course = r.end(5000);
    const take = record({ foldProps: true });
    const { recording } = replaceDesignChapter(course, 0, take.end(2000), { course: null, take: null });
    const next = recording.chapters[1]!.t;
    expect(designStateAt(recording, next - 1).state.ui.desk?.foldProps).toBe(true);
    expect(designStateAt(recording, next + 5).state.ui.desk?.foldProps).toBe(false);
  });
});
