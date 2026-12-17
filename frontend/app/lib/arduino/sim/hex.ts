/**
 * Loads an Intel HEX program, as arduino-cli writes it, into the flash memory
 * of the emulated processor. Returns the number of bytes loaded.
 */
export function loadIntelHex(source: string, target: Uint8Array): number {
  let highAddress = 0;
  let loaded = 0;
  for (const rawLine of source.split('\n')) {
    const line = rawLine.trim();
    if (!line.startsWith(':')) continue;
    const length = parseInt(line.slice(1, 3), 16);
    const address = parseInt(line.slice(3, 7), 16);
    const type = parseInt(line.slice(7, 9), 16);
    if (Number.isNaN(length) || Number.isNaN(address) || Number.isNaN(type)) {
      throw new Error('Invalid Intel HEX record');
    }
    if (type === 0) {
      const base = highAddress + address;
      for (let i = 0; i < length; i++) {
        const byte = parseInt(line.slice(9 + i * 2, 11 + i * 2), 16);
        if (Number.isNaN(byte) || base + i >= target.length) {
          throw new Error('Intel HEX record outside the program memory');
        }
        target[base + i] = byte;
      }
      loaded += length;
    } else if (type === 1) {
      break;
    } else if (type === 2) {
      highAddress = parseInt(line.slice(9, 13), 16) << 4;
    } else if (type === 4) {
      highAddress = parseInt(line.slice(9, 13), 16) * 0x10000;
    }
  }
  return loaded;
}
