import { UPLOAD_CHUNK_BYTES } from '#shared/types/school';
import { MAX_MONTAGE_BYTES } from './recording-summary';

/** What a request may weigh when its route needs no more: a sketch of 100 KB fits, with its JSON around it. */
const USUAL_BYTES = 256 * 1024;
/** A montage, with its title and description. */
const MONTAGE_BYTES = MAX_MONTAGE_BYTES + 64 * 1024;

/** The largest body accepted at this address. */
export function maxBodyBytes(method: string, path: string): number {
  const pathname = path.split('?')[0]!;
  if (method === 'PUT' && /^\/api\/courses\/[^/]+\/upload\/[^/]+$/.test(pathname)) return UPLOAD_CHUNK_BYTES;
  if (method === 'POST' && /^\/api\/courses\/[^/]+\/attempts$/.test(pathname)) return MONTAGE_BYTES;
  if ((method === 'POST' && pathname === '/api/montages') || (method === 'PATCH' && /^\/api\/montages\/[^/]+$/.test(pathname))) return MONTAGE_BYTES;
  return USUAL_BYTES;
}

/** The HTTP status that refuses a request before its body is read, or null when it may go on. */
export function refuseBody(method: string, path: string, headers: { length?: string; encoding?: string }): 411 | 413 | null {
  // Without an announced length there is nothing to check; browsers and nginx always give one.
  if (headers.encoding) return 411;
  return Number(headers.length ?? 0) > maxBodyBytes(method, path) ? 413 : null;
}
