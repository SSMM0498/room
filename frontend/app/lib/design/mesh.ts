import { MAX_MESH_CHARS, MAX_MESH_TRIANGLES } from '../../types/design';

/**
 * Shapes brought from a file. Their triangles are kept once in the model
 * (`meshes`), under a name made from their content; the objects only give that
 * name, so that moving one does not repeat its triangles.
 *
 * The text is base64: the number of points and of triangles (32 bits each), the
 * points (three numbers of 16 bits, shares of the size of the object), then the
 * three corners of each triangle (16 bits).
 */

export interface Triangles {
  /** From -0.5 to 0.5 along each axis. */
  positions: Float32Array;
  index: Uint32Array;
}

const STEPS = 65535;

export function encodeMesh(positions: ArrayLike<number>, index: ArrayLike<number>): string {
  const bytes = new Uint8Array(8 + (positions.length + index.length) * 2);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, positions.length / 3, true);
  view.setUint32(4, index.length / 3, true);
  for (let i = 0; i < positions.length; i++) view.setUint16(8 + i * 2, Math.min(STEPS, Math.max(0, Math.round((positions[i]! + 0.5) * STEPS))), true);
  for (let i = 0; i < index.length; i++) view.setUint16(8 + (positions.length + i) * 2, index[i]!, true);
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}

/** Reads a text that cannot be trusted. Null when it is not a mesh this version accepts. */
export function decodeMesh(text: unknown): Triangles | null {
  if (typeof text !== 'string' || text.length > MAX_MESH_CHARS || text.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(text)) return null;
  const binary = atob(text);
  if (binary.length < 8) return null;
  const view = new DataView(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) view.setUint8(i, binary.charCodeAt(i));
  const [points, triangles] = [view.getUint32(0, true), view.getUint32(4, true)];
  if (points < 4 || points > STEPS || triangles < 4 || triangles > MAX_MESH_TRIANGLES || binary.length !== 8 + (points + triangles) * 6) return null;
  const positions = new Float32Array(points * 3);
  for (let i = 0; i < positions.length; i++) positions[i] = view.getUint16(8 + i * 2, true) / STEPS - 0.5;
  const index = new Uint32Array(triangles * 3);
  for (let i = 0; i < index.length; i++) {
    index[i] = view.getUint16(8 + (positions.length + i) * 2, true);
    if (index[i]! >= points) return null;
  }
  return { positions, index };
}

/** The texts read lately: a course shows the same model many times a second. */
const known = new Set<string>();
export function isMesh(text: unknown): text is string {
  if (known.has(text as string)) return true;
  if (!decodeMesh(text)) return false;
  if (known.size >= 20) known.clear();
  known.add(text as string);
  return true;
}

/** A name made from the content: the same file brought twice is kept once. */
export function meshName(text: string): string {
  let [a, b] = [0xDEADBEEF, 0x41C6CE57];
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    a = Math.imul(a ^ code, 2654435761);
    b = Math.imul(b ^ code, 1597334677);
  }
  return `m${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}`;
}

// ------------------------------------------------------------------ STL

export const MAX_STL_BYTES = 50 * 1024 * 1024;
const MAX_STL_TRIANGLES = 1_000_000;

/** The corners of the triangles of an STL file, binary or text, in millimetres; null when it is not one. */
export function readStl(bytes: Uint8Array): Float32Array | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = bytes.length >= 84 ? view.getUint32(80, true) : 0;
  let corners: Float32Array;
  // Some binary files start with the word "solid" too: their length tells.
  if (count > 0 && count <= MAX_STL_TRIANGLES && bytes.length >= 84 + count * 50 && bytes.length < 84 + count * 50 + 512) {
    corners = new Float32Array(count * 9);
    for (let t = 0; t < count; t++) for (let i = 0; i < 9; i++) corners[t * 9 + i] = view.getFloat32(84 + t * 50 + 12 + i * 4, true);
  } else {
    const text = new TextDecoder().decode(bytes);
    if (!/^\s*solid\b/.test(text)) return null;
    const found: number[] = [];
    for (const match of text.matchAll(/\bvertex\s+(\S+)\s+(\S+)\s+(\S+)/g)) {
      found.push(Number(match[1]), Number(match[2]), Number(match[3]));
      if (found.length > MAX_STL_TRIANGLES * 9) return null;
    }
    corners = new Float32Array(found);
  }
  return corners.length >= 36 && corners.length % 9 === 0 && corners.every(Number.isFinite) ? corners : null;
}

/** Gives the corners that are at the same place one number: an STL file repeats each of them. */
export function weld(corners: Float32Array): { positions: Float32Array; index: Uint32Array } {
  const places = new Map<string, number>();
  const positions: number[] = [];
  const index: number[] = [];
  for (let t = 0; t < corners.length; t += 9) {
    const triangle = [0, 3, 6].map((corner) => {
      const [x, y, z] = [corners[t + corner]! + 0, corners[t + corner + 1]! + 0, corners[t + corner + 2]! + 0];
      const key = `${x},${y},${z}`;
      let place = places.get(key);
      if (place === undefined) {
        place = positions.length / 3;
        places.set(key, place);
        positions.push(x, y, z);
      }
      return place;
    });
    if (triangle[0] !== triangle[1] && triangle[1] !== triangle[2] && triangle[0] !== triangle[2]) index.push(...triangle);
  }
  return { positions: new Float32Array(positions), index: new Uint32Array(index) };
}
