import { describe, expect, it } from 'vitest';
import { placeMarks } from '../../app/lib/arduino/course/marks';

describe('the attempts on the line of a course', () => {
  it('stay at their instant when nothing is there', () => {
    expect(placeMarks([100, 300], [200], 500, 18)).toEqual([100, 300]);
  });
  it('stand beside a checkpoint, and beside one another', () => {
    expect(placeMarks([200, 200, 200], [200], 500, 18)).toEqual([218, 182, 236]);
  });
  it('stay on the line at both ends', () => {
    expect(placeMarks([500], [500], 500, 18)).toEqual([482]);
    expect(placeMarks([0], [0], 500, 18)).toEqual([18]);
  });
  it('do not go onto the next checkpoint', () => {
    expect(placeMarks([200], [200, 215], 500, 18)).toEqual([182]);
  });
  it('keep their instant when the line is full', () => {
    expect(placeMarks([5], [5], 10, 18)).toEqual([5]);
  });
});
