import { describe, expect, it } from 'vitest';
import type { DesignModel } from '../../app/types/design';
import { addShape, addTemplate, emptyModel, groupItems } from '../../app/lib/design/model';
import { TEMPLATES } from '../../app/lib/design/templates';
import { DesignRecorder } from '../../app/lib/design/course/recorder';
import type { DesignRecording } from '../../app/lib/design/course/types';
import { cutRecording } from '../../server/utils/catalog';
import { MAX_DESIGN_EVENTS } from '../../app/lib/design/course/check';
import { parseRecording, RecordingError, summarizeRecording } from '../../server/utils/recording-summary';

type Loose = Record<string, unknown>;

const template = TEMPLATES[0]!;
const room = { min: [-10, -10, 0], max: [10, 10, 20] } as const;

/** A recorder on a clock the test moves by hand. */
function studio(model: DesignModel = emptyModel()) {
  let now = 0;
  const recorder = new DesignRecorder({ model, locale: 'en', now: () => now });
  return { recorder, wait: (ms: number) => { now += ms; } };
}

const checkpoint = (id: string, t: number, title: string) => ({ id, t, title, instruction: '', checks: [], hints: [] });

/**
 * 45 s in two chapters: a named box dug by a hole in a group, then a sphere and a
 * template. The last chapter mark is at the end, so the last state holds everything.
 */
function lesson(): DesignRecording {
  const { recorder, wait } = studio();
  const model = emptyModel();
  recorder.start();
  recorder.addChapter('One');
  wait(5_000);
  const a = addShape(model, 'box', [0, 0]);
  a.name = 'Base plate';
  recorder.captureModel(model);
  recorder.setSelection([a.id]);
  wait(2_000);
  const b = addShape(model, 'cylinder', [5, 0], true);
  recorder.captureModel(model);
  const group = groupItems(model, [a.id, b.id], { min: [...room.min], max: [...room.max] })!;
  group.name = 'Casing';
  recorder.captureModel(model);
  wait(13_000);
  recorder.addChapter('Two');
  wait(5_000);
  addShape(model, 'sphere', [40, 0]).name = 'Knob';
  addShape(model, 'cylinder', [80, 0], true);
  addTemplate(model, template, [0, 80]);
  recorder.captureModel(model);
  recorder.setCamera({ p: [100, -100, 80], t: [0, 0, 0] });
  wait(20_000);
  recorder.addChapter('End');
  const recording = recorder.finish();
  recording.checkpoints = [checkpoint('c1', 10_000, 'Dig it'), checkpoint('c2', 30_000, 'Add the knob')];
  return recording;
}

const valid = lesson();
const copy = () => JSON.parse(JSON.stringify(valid)) as Loose & {
  initial: { model: { items: unknown[] }; ui: Loose };
  events: Loose[];
  snapshots: Loose[];
};
type Mutable = ReturnType<typeof copy>;

function codeOf(run: () => unknown): string | null {
  try {
    run();
    return null;
  } catch (error) {
    expect(error).toBeInstanceOf(RecordingError);
    return (error as RecordingError).message;
  }
}

function refused(mutate: (recording: Mutable) => void, code: string) {
  const recording = copy();
  mutate(recording);
  expect(codeOf(() => summarizeRecording(recording))).toBe(code);
}

const badItem = (over: Loose = {}) => ({ id: 'x', kind: 'box', size: [10, 10, 10], pos: [0, 0, 5], rot: [0, 0, 0], ...over });
/** Puts one event at the start of the recording. */
const withEvent = (event: unknown) => (recording: Mutable) => {
  recording.events.unshift(event as Loose);
  recording.snapshots = [];
};

describe('a recording of the 3D workshop', () => {
  it('is summarised from what the recorder made', () => {
    const summary = summarizeRecording(copy());
    expect(summary.workshop).toBe('design');
    expect(summary.duration).toBe(45_000);
    expect(summary.chapters).toEqual([{ title: 'One', at: 0 }, { title: 'Two', at: 20_000 }, { title: 'End', at: 45_000 }]);
    expect(summary.checkpoints).toEqual([{ id: 'c1', title: 'Dig it', at: 10_000 }, { id: 'c2', title: 'Add the knob', at: 30_000 }]);
    // The group and the sphere: not the holes, the children of the group or the template.
    expect(summary.parts).toEqual([
      { type: 'group', label: 'group', count: 1 },
      { type: 'sphere', label: 'sphere', count: 1 },
    ]);
    expect(summary.eventCount).toBe(valid.events.length);
    expect(summary.texts).toEqual(expect.arrayContaining(['One', 'Two', 'Dig it', 'Add the knob', 'Base plate', 'Casing', 'Knob']));
  });

  it('is read from its text too', () => {
    expect(parseRecording(JSON.stringify(valid)).workshop).toBe('design');
  });

  it('accepts every kind of event when it is well formed', () => {
    const recording = copy();
    recording.snapshots = [];
    recording.events = [
      { t: 0, a: 'ui:tool', p: { tool: 'measure' } },
      { t: 0, a: 'ui:pointer', p: { p: [1, 2, 3] } },
      { t: 0, a: 'ui:pointer', p: { on: 'toolbar', x: 1, y: 2 } },
      { t: 0, a: 'ui:pointer', p: null },
      { t: 0, a: 'ui:draft', p: { kind: 'template', ref: template.ref, at: [0, 0] } },
      { t: 0, a: 'ui:draft', p: null },
      { t: 0, a: 'ui:measure', p: { a: [0, 0, 0], b: [1, 1, 1] } },
      { t: 0, a: 'ui:measure', p: null },
      { t: 0, a: 'ui:click' },
      { t: 0, a: 'ui:intent', p: { k: 'group' } },
      { t: 0, a: 'ui:peer', p: { id: 'p1', peer: { name: 'Ann', n: 1, pointer: null } } },
      { t: 0, a: 'ui:peer', p: { id: 'p1', peer: null } },
      { t: 0, a: 'model', p: { d: ['abc'], o: ['def'] } },
    ];
    expect(summarizeRecording(recording).eventCount).toBe(13);
  });

  it('still reads an Arduino recording as one', () => {
    const summary = summarizeRecording({
      kind: 'room-arduino-course',
      format: 2,
      duration: 1_000,
      events: [],
      snapshots: [],
      chapters: [],
      programs: {},
      initial: { montage: { format: 1, parts: [{ id: 'l', type: 'led', x: 0, y: 0, rot: 0 }], wires: [], code: { text: 'x' } } },
    });
    expect(summary.workshop).toBe('arduino');
    expect(summary.parts).toEqual([{ type: 'led', label: 'led', count: 1 }]);
  });
});

describe('a 3D recording that is refused', () => {
  it('has the wrong kind, format or duration', () => {
    refused((r) => { r.kind = 'room-other-course'; }, 'not-a-recording');
    refused((r) => { r.format = 2; }, 'unsupported-format');
    refused((r) => { r.duration = -1; }, 'bad-duration');
    refused((r) => { r.duration = 'long'; }, 'bad-duration');
    refused((r) => { delete r.duration; }, 'bad-duration');
  });

  it('is not an object, or not JSON', () => {
    for (const value of [null, 1, 'x', []]) expect(codeOf(() => summarizeRecording(value))).toBe('not-a-recording');
    expect(codeOf(() => parseRecording('{not json'))).toBe('not-json');
  });

  it.each([
    ['is missing', undefined],
    ['has no interface state', { model: emptyModel() }],
    ['has no model', { ui: {} }],
    ['holds an item far too large', { model: { format: 1, unit: 'mm', items: [badItem({ size: [1e9, 1, 1] })] }, ui: {} }],
    ['holds an unknown kind', { model: { format: 1, unit: 'mm', items: [badItem({ kind: 'script' })] }, ui: {} }],
    ['holds an unknown template', { model: { format: 1, unit: 'mm', items: [badItem({ kind: 'template', props: { ref: 'nope' } })] }, ui: {} }],
  ])('has a starting state that %s', (_name, initial) => {
    refused((r) => { (r as Loose).initial = initial; }, 'bad-state');
  });

  it.each([
    ['is not an object', 7],
    ['has an unknown action', { t: 0, a: 'eval' }],
    ['has no time', { a: 'ui:click' }],
    ['has a time that is not a number', { t: '0', a: 'ui:click' }],
    ['is before the start', { t: -1, a: 'ui:click' }],
    ['has an invalid item', { t: 0, a: 'model', p: { s: [badItem({ size: [1e9, 1, 1] })] } }],
    ['has an item of an unknown template', { t: 0, a: 'model', p: { s: [badItem({ kind: 'template', props: { ref: 'nope' } })] } }],
    ['removes something that is not an id', { t: 0, a: 'model', p: { d: [1] } }],
    ['has no patch', { t: 0, a: 'model' }],
    ['selects something that is not a string', { t: 0, a: 'ui:select', p: { ids: [1] } }],
    ['has a camera with NaN', { t: 0, a: 'ui:camera', p: { p: [Number.NaN, 0, 0], t: [0, 0, 0] } }],
    ['has a camera with a missing vector', { t: 0, a: 'ui:camera', p: { p: [0, 0, 0] } }],
    ['has an unknown tool', { t: 0, a: 'ui:tool', p: { tool: 'laser' } }],
    ['has a pointer on nothing', { t: 0, a: 'ui:pointer', p: {} }],
    ['has a pointer with a short point', { t: 0, a: 'ui:pointer', p: { p: [1, 2] } }],
    ['has a pointer without a position', { t: 0, a: 'ui:pointer', p: { on: 'bar', x: 1 } }],
    ['brings an unknown template', { t: 0, a: 'ui:draft', p: { kind: 'template', ref: 'nope', at: [0, 0] } }],
    ['brings something nowhere', { t: 0, a: 'ui:draft', p: { kind: 'box' } }],
    ['measures from nowhere', { t: 0, a: 'ui:measure', p: { b: [0, 0, 0] } }],
    ['has an unknown intent', { t: 0, a: 'ui:intent', p: { k: 'hack' } }],
    ['has a peer without a name', { t: 0, a: 'ui:peer', p: { id: 'p1', peer: { n: 1, pointer: null } } }],
    ['has a peer with a bad id', { t: 0, a: 'ui:peer', p: { id: 'a b', peer: null } }],
    ['has a peer with a bad pointer', { t: 0, a: 'ui:peer', p: { id: 'p1', peer: { name: 'A', n: 1, pointer: {} } } }],
  ])('has an event that %s', (_name, event) => {
    refused(withEvent(event), 'bad-event');
  });

  it('has events out of order or past the end', () => {
    refused((r) => { r.events.push({ t: 0, a: 'ui:click' }); }, 'bad-event');
    refused((r) => { r.events.push({ t: 45_001, a: 'ui:click' }); }, 'bad-event');
  });

  it('has a bad snapshot', () => {
    const state = { model: emptyModel(), ui: {} };
    refused((r) => { r.snapshots = [null as unknown as Loose]; }, 'bad-state');
    refused((r) => { r.snapshots = [{ t: 0, i: 0, state: { model: { format: 1 }, ui: {} } }]; }, 'bad-state');
    refused((r) => { r.snapshots = [{ t: 0, i: r.events.length + 1, state }]; }, 'bad-state');
    refused((r) => { r.snapshots = [{ t: 0, i: -1, state }]; }, 'bad-state');
    refused((r) => { r.snapshots = [{ t: 0, i: 0.5, state }]; }, 'bad-state');
    refused((r) => { r.snapshots = [{ t: 'now', i: 0, state }]; }, 'bad-state');
  });

  it('has too many events', () => {
    refused((r) => {
      r.snapshots = [];
      r.events = Array.from({ length: MAX_DESIGN_EVENTS + 1 }, () => ({ t: 0, a: 'ui:click' }));
    }, 'too-many-events');
  });
});

describe('cutting a 3D recording for a preview', () => {
  it('keeps nothing from after the limit, and is still a recording', () => {
    const cut = cutRecording(valid, 20_000);
    expect(cut.duration).toBe(20_000);
    for (const list of [cut.events, cut.snapshots, cut.chapters, cut.checkpoints!]) {
      expect(list.length).toBeGreaterThan(0);
      expect(list.every(entry => entry.t <= 20_000)).toBe(true);
    }
    expect(JSON.stringify(cut)).not.toContain('Knob');
    const summary = summarizeRecording(JSON.parse(JSON.stringify(cut)));
    expect(summary.duration).toBe(20_000);
    expect(summary.checkpoints.map(c => c.id)).toEqual(['c1']);
  });
});

describe('what the check of a 3D recording lets through', () => {
  // Bug: parts and texts come from the last snapshot only; what was added after it is ignored.
  it('summarises the model as the course ends', () => {
    const { recorder, wait } = studio();
    const model = emptyModel();
    recorder.start();
    wait(1_000);
    addShape(model, 'box').name = 'Late name';
    recorder.captureModel(model);
    wait(1_000);
    const summary = summarizeRecording(recorder.finish());
    expect(summary.parts).toEqual([{ type: 'box', label: 'box', count: 1 }]);
    expect(summary.texts).toContain('Late name');
  });

  // Bug: only `isObject(state.ui)` is checked; the fields of a starting or snapshot state are not.
  it('refuses an interface state the player cannot show', () => {
    refused((r) => { r.initial.ui = { selection: 5, tool: 'laser', camera: 'here' }; }, 'bad-state');
  });

  // Bug: the items of the events add up past the limit of a model (each patch alone is checked).
  it('refuses events that build a model larger than any model may be', () => {
    const patch = (from: number) => ({ s: Array.from({ length: 500 }, (_, i) => badItem({ id: `i${from + i}` })) });
    const recording = copy();
    recording.snapshots = [];
    recording.events = [{ t: 0, a: 'model', p: patch(0) }, { t: 0, a: 'model', p: patch(500) }];
    expect(codeOf(() => summarizeRecording(recording))).not.toBeNull();
  });
});
