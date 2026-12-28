import { describe, expect, it } from 'vitest';
import PocketBase from 'pocketbase';
import { cutRecording, durationFilter, parseChapters, parseCheckpoints, pathFilter, previewLimit, searchTerms, workshopFilter } from '../../server/utils/catalog';

const chapters = [{ title: 'One', at: 0 }, { title: 'Two', at: 60_000 }, { title: 'Three', at: 120_000 }];

describe('previewLimit', () => {
  it('has no limit for a free course or for someone with full access', () => {
    expect(previewLimit('free', chapters, false)).toBeNull();
    expect(previewLimit('premium', chapters, true)).toBeNull();
  });

  it('stops a premium preview at the start of the second chapter', () => {
    expect(previewLimit('premium', chapters, false)).toBe(60_000);
  });

  it('offers nothing when there is no second chapter to stop at', () => {
    expect(previewLimit('premium', [chapters[0]!], false)).toBe(0);
    expect(previewLimit('premium', [], false)).toBe(0);
  });
});

describe('cutRecording', () => {
  it('drops what comes after the limit and shortens the duration', () => {
    const recording = {
      kind: 'room-arduino-course',
      duration: 180_000,
      events: [{ t: 0, a: 'sim:start', p: { program: 'p' } }, { t: 59_000 }, { t: 60_001, a: 'sim:start', p: { program: 'q' } }, { t: 170_000 }],
      snapshots: [{ t: 0 }, { t: 60_000 }, { t: 120_000 }],
      chapters: [{ t: 0, title: 'One' }, { t: 60_000, title: 'Two' }],
      checkpoints: [{ t: 90_000 }],
      programs: { p: 1, q: 2 },
    };
    const cut = cutRecording(recording, 60_000);
    expect(cut.duration).toBe(60_000);
    expect(cut.events.map(event => event.t)).toEqual([0, 59_000]);
    expect(cut.snapshots).toEqual([{ t: 0 }, { t: 60_000 }]);
    expect(cut.chapters).toHaveLength(2);
    expect(cut.checkpoints).toEqual([]);
    expect(cut.programs).toEqual({ p: 1 });
    expect(recording.events).toHaveLength(4); // the input is left alone
  });

  it('does not lengthen a recording shorter than the limit', () => {
    expect(cutRecording({ duration: 10, events: [] }, 60_000).duration).toBe(10);
  });
});

describe('stored JSON', () => {
  it('keeps well-formed chapters and checkpoints, in time order', () => {
    expect(parseChapters([{ title: 'b', at: 5 }, { title: 'a', at: 1 }, { nope: true }, null])).toEqual([
      { title: 'a', at: 1 }, { title: 'b', at: 5 },
    ]);
    expect(parseChapters(null)).toEqual([]);
    expect(parseCheckpoints([{ id: 'x', title: 'T', at: 3 }, { title: 'no id', at: 1 }])).toEqual([{ id: 'x', title: 'T', at: 3 }]);
  });
});

describe('workshopFilter', () => {
  it('counts what has no workshop as Arduino, and ignores anything else', () => {
    expect(workshopFilter('design')).toBe('workshop = "design"');
    expect(workshopFilter('arduino')).toBe('workshop != "design"');
    expect(workshopFilter('" || id != "')).toBeNull();
  });
});

describe('durationFilter', () => {
  it('knows the three bands and nothing else', () => {
    expect(durationFilter('short')).toContain('300000');
    expect(durationFilter('medium')).toContain('900000');
    expect(durationFilter('long')).toContain('900000');
    expect(durationFilter('forever')).toBeNull();
  });
});

describe('searchTerms', () => {
  it('keeps a title or a few keywords as they are', () => {
    expect(searchTerms('Blink an LED')).toEqual(['Blink an LED']);
    expect(searchTerms('robot car')).toEqual(['robot car']);
  });

  it('keeps the words that matter in a question', () => {
    expect(searchTerms('Comment faire clignoter une LED ?')).toEqual(['clignoter', 'led']);
    expect(searchTerms("Je veux utiliser des capteurs de température")).toEqual(['capteur', 'température']);
    expect(searchTerms('How do I play a melody on a buzzer?')).toEqual(['play', 'melody', 'buzzer']);
  });

  it('falls back on the text when nothing else is left', () => {
    expect(searchTerms('comment faire')).toEqual(['comment faire']);
  });
});

describe('pathFilter', () => {
  const pb = new PocketBase('http://localhost');

  it('keeps the filters a path has', () => {
    expect(pathFilter(pb, {})).toBe('status = "public"');
    expect(pathFilter(pb, { shelf: 'official', theme: 'motors', level: 'beginner', access: 'free', sort: 'recent' }))
      .toBe('status = "public" && kind != "tutorial" && themes.slug ?= \'motors\' && level = \'beginner\' && access != "premium"');
  });

  it('tells the shelves apart', () => {
    expect(pathFilter(pb, { shelf: 'community' })).toBe('status = "public" && kind = "tutorial"');
  });

  it('matches no path with a filter of the courses only', () => {
    for (const q of [{ workshop: 'design' }, { language: 'fr' }, { duration: 'short' }, { board: 'uno' }]) expect(pathFilter(pb, q)).toBeNull();
  });
});
