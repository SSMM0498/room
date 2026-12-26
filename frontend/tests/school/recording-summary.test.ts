import { describe, expect, it } from 'vitest';
import {
  RecordingError, parseRecording, partLines, summarizeRecording, validateMontageDocument,
} from '../../server/utils/recording-summary';

const part = (type: string, id = type) => ({ id, type, x: 0, y: 0, rot: 0 });
const montage = (...types: string[]) => ({
  format: 1, parts: types.map((t, i) => part(t, `p${i}`)), wires: [], code: { mode: 'text', text: 'void setup(){}' },
});

const recording = (over: Record<string, unknown> = {}) => ({
  kind: 'room-arduino-course',
  format: 2,
  duration: 61_234.4,
  locale: 'en',
  initial: { montage: montage('arduino-uno'), ui: {}, compile: null, sim: null },
  events: [{ t: 10, a: 'ui:click' }, { t: 20, a: 'ui:tab', p: { tab: 'serial' } }],
  snapshots: [],
  chapters: [{ t: 0, title: 'Intro' }, { t: 30_000, title: 'Wiring' }],
  programs: {},
  checkpoints: [{ id: 'c1', t: 40_000, title: 'Add a resistor' }],
  ...over,
});

describe('summarizeRecording', () => {
  it('copies duration, chapters and checkpoints', () => {
    const s = summarizeRecording(recording());
    expect(s.duration).toBe(61_234);
    expect(s.chapters).toEqual([{ title: 'Intro', at: 0 }, { title: 'Wiring', at: 30_000 }]);
    expect(s.checkpoints).toEqual([{ id: 'c1', title: 'Add a resistor', at: 40_000 }]);
    expect(s.eventCount).toBe(2);
  });

  it('counts the parts of the last snapshot, without the board', () => {
    const s = summarizeRecording(recording({
      snapshots: [
        { t: 0, i: 0, state: { montage: montage('arduino-uno'), ui: { parts: [], wires: [] } } },
        { t: 1, i: 1, state: { montage: montage('arduino-uno', 'led', 'led', 'resistor'), ui: { parts: [], wires: [] } } },
      ],
    }));
    expect(s.parts).toEqual([
      { type: 'led', label: 'led', count: 2 },
      { type: 'resistor', label: 'resistor', count: 1 },
    ]);
  });

  it('falls back to the initial montage', () => {
    const s = summarizeRecording(recording({ initial: { montage: montage('arduino-uno', 'servo') } }));
    expect(s.parts).toEqual([{ type: 'servo', label: 'servo', count: 1 }]);
  });

  it('accepts format 1 and works without checkpoints', () => {
    const s = summarizeRecording(recording({ format: 1, checkpoints: undefined }));
    expect(s.checkpoints).toEqual([]);
  });

  it('rejects other kinds and formats', () => {
    expect(() => summarizeRecording(recording({ kind: 'other' }))).toThrow(RecordingError);
    expect(() => summarizeRecording(recording({ format: 3 }))).toThrow('unsupported-format');
    expect(() => summarizeRecording(null)).toThrow('not-a-recording');
    expect(() => parseRecording('{nope')).toThrow('not-json');
  });

  it.each([
    ['an event the player does not know', { events: [{ t: 10, a: 'nope' }] }],
    ['a change of the circuit that is not one', { events: [{ t: 10, a: 'circuit', p: { ps: [null] } }] }],
    ['an event without its content', { events: [{ t: 10, a: 'ui:select' }] }],
    ['events out of order', { events: [{ t: 20, a: 'ui:click' }, { t: 10, a: 'ui:click' }] }],
  ])('refuses %s: it would be played in other people\'s browsers', (_, over) => {
    expect(() => summarizeRecording(recording(over))).toThrow('bad-event');
  });
});

describe('validateMontageDocument', () => {
  it('accepts a montage', () => {
    expect(validateMontageDocument(montage('led'))).toBeNull();
  });

  it('rejects malformed documents', () => {
    expect(validateMontageDocument(null)).toBe('bad-format');
    expect(validateMontageDocument({ ...montage(), format: 2 })).toBe('bad-format');
    expect(validateMontageDocument({ ...montage(), wires: 'x' })).toBe('bad-parts');
    expect(validateMontageDocument({ ...montage(), code: { text: 3 } })).toBe('bad-code');
  });

  it('rejects 2 MB and more', () => {
    const big = { ...montage(), code: { mode: 'text', text: 'x'.repeat(2 * 1024 * 1024) } };
    expect(validateMontageDocument(big)).toBe('too-large');
  });
});

describe('partLines', () => {
  it('is empty for a board alone', () => {
    expect(partLines(montage('arduino-uno', 'breadboard'))).toEqual([]);
    expect(partLines(undefined)).toEqual([]);
  });
});
