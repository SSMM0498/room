import type { Workshop } from '#shared/types/school';
import { applyEvent } from '../../app/lib/arduino/course/state';
import type { CourseEvent } from '../../app/lib/arduino/course/types';
import { checkEvents, checkOp, checkProgram, checkStage, checkTouch } from '../../app/lib/arduino/live/check';
import { LIVE_SLIDES, type LiveStage, recentPrograms } from '../../app/lib/arduino/live/protocol';
import { applyDesignEvent } from '../../app/lib/design/course/state';
import type { DesignEvent } from '../../app/lib/design/course/types';
import { checkDesignEvents, checkDesignOp, checkDesignStage, checkDesignTouch } from '../../app/lib/design/live/check';
import type { DesignLiveStage } from '../../app/lib/design/live/protocol';
import { checkSlide, type Slide } from '../../app/lib/slides/format';
import { modelProblem } from '../../app/lib/design/model';
import { MAX_DESIGN_ITEMS } from '../../app/types/design';

/**
 * What the room of a live (live-room.ts) must know of the workshop it takes
 * place in: how to check what a browser sent, and how to keep the workshop up to
 * date for those who join. A check returns a clean copy, or null.
 */
export interface LiveBench {
  checkStage: (stage: unknown) => object | null;
  checkOp: (op: unknown) => object | null;
  checkTouch: (touch: unknown) => object | null;
  checkEvents: (events: unknown) => boolean;
  /** Applies checked events to the workshop, in place. False when it is no longer one that can be kept. */
  apply: (stage: object, events: unknown) => boolean;
  /** Characters the workshop takes. */
  size: (stage: object) => number;
  /** Compiled programs: the Arduino workshop only. */
  checkProgram: (id: unknown, program: unknown) => ReturnType<typeof checkProgram>;
  addProgram: (stage: object, id: string, program: NonNullable<ReturnType<typeof checkProgram>>) => void;
  /** The slides of the instructor. */
  checkSlide: (slide: unknown) => Slide | null;
  addSlide: (stage: object, slide: Slide) => void;
}

const arduino: LiveBench = {
  checkStage,
  checkOp,
  checkTouch,
  checkEvents,
  apply(stage, events) {
    const kept = stage as LiveStage;
    for (const event of events as CourseEvent[]) {
      applyEvent(kept.state, event);
      if (event.a === 'code') kept.rev++;
    }
    return true;
  },
  size: stage => JSON.stringify((stage as LiveStage).state).length,
  checkProgram,
  addProgram(stage, id, program) {
    const kept = stage as LiveStage;
    kept.programs = recentPrograms({ ...kept.programs, [id]: program }, kept.state);
  },
  checkSlide: slide => checkSlide((slide as Slide | undefined)?.id, slide),
  addSlide(stage, slide) {
    const kept = stage as LiveStage;
    kept.slides = [...(kept.slides ?? []).filter(known => known.id !== slide.id), slide].slice(-LIVE_SLIDES);
  },
};

const design: LiveBench = {
  checkStage: checkDesignStage,
  checkOp: checkDesignOp,
  checkTouch: checkDesignTouch,
  checkEvents: checkDesignEvents,
  apply(stage, events) {
    const { state } = stage as DesignLiveStage;
    for (const event of events as DesignEvent[]) {
      applyDesignEvent(state, event);
      if (state.model.items.length > MAX_DESIGN_ITEMS || (event.a === 'model' && event.p.m && modelProblem(state.model) === 'too-heavy')) return false;
    }
    return true;
  },
  size: stage => JSON.stringify((stage as DesignLiveStage).state).length,
  checkProgram: () => null,
  addProgram: () => { /* nothing is compiled in the 3D workshop */ },
  checkSlide: () => null,
  addSlide: () => { /* no slides there yet */ },
};

export const BENCHES: Record<Workshop, LiveBench> = { arduino, design };
