import type { RecordModel } from 'pocketbase';
import type PocketBase from 'pocketbase';

/**
 * What is sent of a premium course to someone who may not read it in full. The cut
 * of the voice is worked out once per file, then kept: only offsets, not the sound.
 */
const MAX_CUTS = 500;
const cuts = new Map<string, VoiceCut | null>();

/** Where the voice is cut, or null when none can be sent (no first chapter, or a format that cannot be cut). */
export async function previewVoice(pb: PocketBase, course: RecordModel, until: number): Promise<VoiceCut | null> {
  if (!course.audio || !course.recording || until <= 0) return null;
  const key = `${course.id}/${course.recording}/${course.audio}/${until}`;
  // One file at a time in memory, whoever asks.
  return await oneAtATime('preview-voice', async () => {
    const known = cuts.get(key);
    if (known !== undefined) return known;
    const [recording, audio] = await Promise.all([fetch(pb.files.getURL(course, course.recording)), fetch(pb.files.getURL(course, course.audio))]);
    if (!recording.ok || !audio.ok) return null;
    const cut = cutVoice(new Uint8Array(await audio.arrayBuffer()), (await recording.json()).voice, until);
    if (cuts.size >= MAX_CUTS) cuts.delete(cuts.keys().next().value!);
    cuts.set(key, cut);
    return cut;
  });
}
