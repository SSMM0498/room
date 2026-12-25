import type { LiveKinds } from '../../arduino/live/protocol';
import type { DesignCourseState, DesignEvent, DesignPointer, ModelPatch } from '../course/types';

/**
 * What the messages of a live carry in the 3D workshop. The messages themselves
 * are those of `lib/arduino/live/protocol.ts`.
 */

/** Something changed in someone else's model. Its owner applies it. */
export interface DesignLiveOp { k: 'step'; step: ModelPatch }

/** The pointer of someone who takes part. */
export interface DesignLiveTouch { pointer: DesignPointer | null }

export interface DesignLiveStage { state: DesignCourseState }

export interface DesignLive extends LiveKinds {
  op: DesignLiveOp;
  stage: DesignLiveStage;
  event: DesignEvent;
  touch: DesignLiveTouch;
}
