/**
 * Sends a recording or a voice file to a course of the school in pieces, and
 * resumes where it stopped after a failure or a closed tab (spec, "Envoi: par
 * morceaux, avec reprise").
 *
 * Server side: /api/courses/:id/upload/start, GET|PUT /upload/:uploadId,
 * POST /upload/:uploadId/finish. The upload id is remembered in localStorage
 * per course and file, with the size and a fingerprint of the content, so a
 * retry asks the server how much it already has and sends only the rest.
 */

const STORAGE_PREFIX = 'room_course_upload_v1:';
const RETRIES_PER_CHUNK = 3;

interface StoredUpload {
  uploadId: string;
  size: number;
  fingerprint: string;
}

async function fingerprint(blob: Blob): Promise<string> {
  // The first and last 64 KB and the size: enough to tell two takes apart without hashing 500 MB.
  const head = await blob.slice(0, 65536).arrayBuffer();
  const tail = await blob.slice(Math.max(0, blob.size - 65536)).arrayBuffer();
  const joined = new Uint8Array(head.byteLength + tail.byteLength);
  joined.set(new Uint8Array(head), 0);
  joined.set(new Uint8Array(tail), head.byteLength);
  const digest = await crypto.subtle.digest('SHA-256', joined);
  return `${blob.size}:${Array.from(new Uint8Array(digest).slice(0, 12), b => b.toString(16).padStart(2, '0')).join('')}`;
}

function readStored(key: string): StoredUpload | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') as StoredUpload | null;
  } catch {
    return null;
  }
}

export interface UploadProgress {
  file: 'recording' | 'audio';
  sent: number;
  size: number;
}

/**
 * Uploads one file and attaches it to the course. Returns what the server's
 * finish step answers (for a recording: the course with its summary).
 */
export async function uploadCourseFile<T = unknown>(
  courseId: string,
  file: 'recording' | 'audio',
  blob: Blob,
  name: string,
  onProgress?: (progress: UploadProgress) => void,
): Promise<T> {
  const key = `${STORAGE_PREFIX}${courseId}:${file}`;
  const print = await fingerprint(blob);
  const base = `/api/courses/${encodeURIComponent(courseId)}/upload`;

  let uploadId = '';
  let received = 0;
  let chunkSize = 4 * 1024 * 1024;
  const stored = readStored(key);
  if (stored && stored.fingerprint === print && stored.size === blob.size) {
    try {
      const state = await $fetch<{ received: number; size: number }>(`${base}/${encodeURIComponent(stored.uploadId)}`);
      if (state.size === blob.size) {
        uploadId = stored.uploadId;
        received = state.received;
      }
    } catch {
      // The server forgot it (expired or finished): start again.
    }
  }
  if (!uploadId) {
    const started = await $fetch<{ uploadId: string; chunkSize: number; received: number }>(`${base}/start`, {
      method: 'POST',
      body: { file, size: blob.size, type: (blob.type || (file === 'recording' ? 'application/json' : 'audio/webm')).split(';')[0], name },
    });
    uploadId = started.uploadId;
    received = started.received ?? 0;
    chunkSize = started.chunkSize || chunkSize;
    localStorage.setItem(key, JSON.stringify({ uploadId, size: blob.size, fingerprint: print } satisfies StoredUpload));
  }

  onProgress?.({ file, sent: received, size: blob.size });
  while (received < blob.size) {
    const chunk = blob.slice(received, Math.min(blob.size, received + chunkSize));
    let attempt = 0;
    for (;;) {
      try {
        const answer = await $fetch<{ received: number }>(`${base}/${encodeURIComponent(uploadId)}`, {
          method: 'PUT',
          query: { offset: received },
          headers: { 'content-type': 'application/octet-stream' },
          body: chunk,
        });
        received = answer.received;
        break;
      } catch (error) {
        attempt++;
        if (attempt >= RETRIES_PER_CHUNK) throw error;
        // The server may have stored the piece before the answer got lost: ask where it is.
        const state = await $fetch<{ received: number }>(`${base}/${encodeURIComponent(uploadId)}`).catch(() => null);
        if (state && state.received > received) {
          received = state.received;
          break;
        }
        await new Promise(resolve => setTimeout(resolve, 500 * attempt));
      }
    }
    onProgress?.({ file, sent: received, size: blob.size });
  }

  const result = await $fetch<T>(`${base}/${encodeURIComponent(uploadId)}/finish`, { method: 'POST' });
  localStorage.removeItem(key);
  return result;
}
