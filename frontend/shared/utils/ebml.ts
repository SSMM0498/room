/** The little that is read of a WebM file, by the server that cuts a preview and by the workshop that trims a voice. */
export const EBML = {
  HEADER: 0x1A45DFA3, SEGMENT: 0x18538067, INFO: 0x1549A966, TRACKS: 0x1654AE6B, CLUSTER: 0x1F43B675,
  TIMECODE_SCALE: 0x2AD7B1, DURATION: 0x4489, TIMECODE: 0xE7, SIMPLE_BLOCK: 0xA3, BLOCK_GROUP: 0xA0, BLOCK: 0xA1,
} as const;

export const uint = (bytes: Uint8Array, at: number, length: number): number => {
  let value = 0;
  for (let i = 0; i < length; i++) value = value * 256 + bytes[at + i]!;
  return value;
};

/** Length in bytes of the variable-size number that starts here, 0 when there is none. */
export const vintLength = (first: number | undefined): number => (first ? Math.clz32(first) - 23 : 0);

export interface EbmlElement {
  id: number;
  /** Where its content starts, and how long it is; Infinity when the file does not say (a live recording). */
  body: number;
  size: number;
}

/** The element that starts at `at`, or null when there is none that makes sense. */
export function readElement(bytes: Uint8Array, at: number): EbmlElement | null {
  const idLength = vintLength(bytes[at]);
  const sizeLength = vintLength(bytes[at + idLength]);
  const body = at + idLength + sizeLength;
  if (!idLength || idLength > 4 || !sizeLength || body > bytes.length) return null;
  // Without the bit that marks its length, taken off first: with it, a long number would be rounded.
  const first = bytes[at + idLength]! - (0x80 >> (sizeLength - 1));
  const rest = uint(bytes, at + idLength + 1, sizeLength - 1);
  const unknown = first === (0x80 >> (sizeLength - 1)) - 1 && bytes.subarray(at + idLength + 1, body).every(byte => byte === 0xFF);
  return { id: uint(bytes, at, idLength), body, size: unknown ? Infinity : first * 2 ** (8 * (sizeLength - 1)) + rest };
}
