import type PocketBase from 'pocketbase';
import type { RecordModel } from 'pocketbase';

/** An attempt as its owner gets it back: the montage at the instant of the course it starts from. */
export interface AttemptView {
  id: string;
  course: string;
  at: number;
  montage: unknown;
  created: string;
  updated: string;
}

export const toAttemptView = (record: RecordModel): AttemptView => ({
  id: record.id,
  course: record.course,
  at: record.at ?? 0,
  montage: record.montage,
  created: record.created,
  updated: record.updated,
});

/** The course, if the user may read it (attempts hang on a course the learner can open). */
export async function readableCourse(pb: PocketBase, courseId: string, user: RecordModel): Promise<RecordModel> {
  let course: RecordModel;
  try {
    course = await pb.collection('courses').getOne(courseId, { fields: 'id,status,author,workshop' });
  } catch {
    throw createError({ statusCode: 404, statusMessage: 'Not found' });
  }
  assertReadable(course as never, user);
  return course;
}

/** A montage document, roughly checked: the workshop validates it fully when it opens it. */
export function assertMontage(value: unknown) {
  const montage = value as { format?: unknown; parts?: unknown; wires?: unknown; code?: { text?: unknown } } | null;
  if (!montage || montage.format !== 1 || !Array.isArray(montage.parts) || !Array.isArray(montage.wires) || typeof montage.code?.text !== 'string') {
    throw createError({ statusCode: 400, statusMessage: 'Invalid montage' });
  }
  if (JSON.stringify(value).length > 2 * 1024 * 1024) {
    throw createError({ statusCode: 413, statusMessage: 'Montage too large' });
  }
}
