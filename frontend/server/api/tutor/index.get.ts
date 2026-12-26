import type { TutorStatus } from '#shared/types/tutor';

/** Whether there is a tutor, and the questions left today. */
export default defineEventHandler(async (event): Promise<TutorStatus> => {
  const mode = tutorMode();
  const user = mode ? await getUser(event) : null;
  return { enabled: mode !== null, demo: mode === 'demo', remaining: user ? await questionsLeft(await adminPb(), user.id) : null };
});
