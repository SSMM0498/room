/**
 * 16×2 character display: an HD44780 controller in 4-bit mode behind a PCF8574
 * I2C expander, wired as on the usual backpack:
 *   P0 = RS, P1 = RW, P2 = E, P3 = backlight, P4..P7 = D4..D7
 *
 * The model only sees the bytes the program writes on the bus. It knows nothing
 * of the library that sends them, so any library that speaks to a real backpack
 * drives it.
 */

const BIT_RS = 0x01;
const BIT_RW = 0x02;
const BIT_ENABLE = 0x04;
const BIT_BACKLIGHT = 0x08;

const COLS = 16;
/** Each of the two lines is 40 characters long in display memory. */
const LINE_LENGTH = 40;

/** Printable characters of the HD44780 A00 ROM that differ from ASCII. */
const ROM_OVERRIDES: Record<number, string> = {
  0x5c: '¥',
  0x7e: '→',
  0x7f: '←',
  0xdf: '°',
  0xe0: 'α',
  0xe2: 'β',
  0xe4: 'µ',
  0xf2: 'θ',
  0xf4: 'Ω',
  0xf7: 'π',
  0xff: '█',
};

export interface LcdView {
  lines: [string, string];
  backlight: boolean;
  cursorCol: number;
  cursorRow: number;
  cursorVisible: boolean;
  blink: boolean;
  displayOn: boolean;
  /** The 8 custom characters, 8 rows of 5 pixels each (bit 4 is the left pixel). */
  customChars: number[][];
  /** For each line, the custom-character slot shown in each column, or -1. */
  customCells: [number[], number[]];
}

export class Lcd1602 {
  private ddram = new Uint8Array(LINE_LENGTH * 2).fill(0x20);
  private cgram = new Uint8Array(64);
  /** Address counter, in display memory or in character-generator memory. */
  private address = 0;
  private inCgram = false;
  private fourBit = false;
  private highNibble: number | null = null;
  private increment = true;
  private shiftOnWrite = false;
  private displayOn = false;
  private cursorOn = false;
  private blinkOn = false;
  private twoLines = false;
  /** Display shift: column of display memory shown in the first cell. */
  private shift = 0;
  private lastExpander = 0;
  private backlightOn = false;
  /** Bumped on every visible change, so that the caller can skip unchanged frames. */
  version = 0;

  /** A byte written to the expander's output port. */
  writeExpander(value: number): void {
    const backlight = (value & BIT_BACKLIGHT) !== 0;
    if (backlight !== this.backlightOn) {
      this.backlightOn = backlight;
      this.version++;
    }
    // The controller latches the bus on the falling edge of E.
    const fallingEnable = (this.lastExpander & BIT_ENABLE) !== 0 && (value & BIT_ENABLE) === 0;
    if (fallingEnable && (this.lastExpander & BIT_RW) === 0) {
      this.latchNibble((this.lastExpander >> 4) & 0x0f, (this.lastExpander & BIT_RS) !== 0);
    }
    this.lastExpander = value;
  }

  /** The expander answers a read with the state of its port. */
  readExpander(): number {
    return this.lastExpander;
  }

  private latchNibble(nibble: number, registerSelect: boolean): void {
    if (!this.fourBit) {
      // After power-up the controller is in 8-bit mode and only D4..D7 are
      // wired: each nibble is a whole instruction. "Function set" with DL = 0
      // (0010) switches to 4-bit mode.
      if (!registerSelect && nibble === 0x02) {
        this.fourBit = true;
        this.highNibble = null;
      }
      return;
    }
    if (this.highNibble === null) {
      this.highNibble = nibble;
      return;
    }
    const byte = (this.highNibble << 4) | nibble;
    this.highNibble = null;
    if (registerSelect) this.writeData(byte);
    else this.writeInstruction(byte);
    this.version++;
  }

  private writeInstruction(value: number): void {
    if (value & 0x80) {
      this.inCgram = false;
      this.address = this.normalizeDdram(value & 0x7f);
    } else if (value & 0x40) {
      this.inCgram = true;
      this.address = value & 0x3f;
    } else if (value & 0x20) {
      // Function set. DL = 1 would go back to 8-bit mode; the three reset
      // nibbles (0011) arrive before 4-bit mode, never here in practice.
      this.twoLines = (value & 0x08) !== 0;
      if (value & 0x10) {
        this.fourBit = false;
        this.highNibble = null;
      }
    } else if (value & 0x10) {
      const right = (value & 0x04) !== 0;
      if (value & 0x08) {
        this.shift = (this.shift + (right ? LINE_LENGTH - 1 : 1)) % LINE_LENGTH;
      } else if (!this.inCgram) {
        this.address = this.stepDdram(this.address, right ? 1 : -1);
      }
    } else if (value & 0x08) {
      this.displayOn = (value & 0x04) !== 0;
      this.cursorOn = (value & 0x02) !== 0;
      this.blinkOn = (value & 0x01) !== 0;
    } else if (value & 0x04) {
      this.increment = (value & 0x02) !== 0;
      this.shiftOnWrite = (value & 0x01) !== 0;
    } else if (value & 0x02) {
      this.inCgram = false;
      this.address = 0;
      this.shift = 0;
    } else if (value & 0x01) {
      this.ddram.fill(0x20);
      this.inCgram = false;
      this.address = 0;
      this.shift = 0;
      this.increment = true;
    }
  }

  private writeData(value: number): void {
    if (this.inCgram) {
      this.cgram[this.address & 0x3f] = value & 0x1f;
      this.address = (this.address + (this.increment ? 1 : 63)) & 0x3f;
      return;
    }
    this.ddram[this.ddramIndex(this.address)] = value;
    this.address = this.stepDdram(this.address, this.increment ? 1 : -1);
    if (this.shiftOnWrite) {
      this.shift = (this.shift + (this.increment ? 1 : LINE_LENGTH - 1)) % LINE_LENGTH;
    }
  }

  /**
   * Display-memory addresses: 0x00..0x27 for line 1 and 0x40..0x67 for line 2
   * (0x00..0x4f on a single line). An address outside falls back to the start.
   */
  private normalizeDdram(address: number): number {
    address &= 0x7f;
    if (!this.twoLines) return address < 80 ? address : 0;
    if (address < LINE_LENGTH) return address;
    if (address >= 0x40 && address < 0x40 + LINE_LENGTH) return address;
    return 0;
  }

  /** Position of an address in the 80 bytes of display memory. */
  private ddramIndex(address: number): number {
    if (!this.twoLines) return address % 80;
    return address >= 0x40 ? LINE_LENGTH + (address - 0x40) : address;
  }

  /** Moves the address counter by one cell, wrapping from one line to the other. */
  private stepDdram(address: number, delta: number): number {
    const index = (this.ddramIndex(address) + delta + 80) % 80;
    if (!this.twoLines) return index;
    return index >= LINE_LENGTH ? 0x40 + (index - LINE_LENGTH) : index;
  }

  view(): LcdView {
    const lines: [string, string] = ['', ''];
    const customCells: [number[], number[]] = [[], []];
    for (let row = 0; row < 2; row++) {
      let text = '';
      for (let col = 0; col < COLS; col++) {
        const code = this.displayOn ? this.ddram[row * LINE_LENGTH + ((col + this.shift) % LINE_LENGTH)]! : 0x20;
        if (code < 0x10) {
          // Custom characters: slots 0..7, mirrored at 8..15.
          customCells[row]!.push(code & 0x07);
          text += ' ';
        } else {
          customCells[row]!.push(-1);
          text += ROM_OVERRIDES[code] ?? (code >= 0x20 && code < 0x7e ? String.fromCharCode(code) : ' ');
        }
      }
      lines[row] = text;
    }

    const index = this.ddramIndex(this.address);
    const cursorRow = index >= LINE_LENGTH ? 1 : 0;
    const cursorCol = ((index % LINE_LENGTH) - this.shift + LINE_LENGTH) % LINE_LENGTH;
    const cursorInView = this.displayOn && !this.inCgram && cursorCol < COLS;

    const customChars: number[][] = [];
    for (let slot = 0; slot < 8; slot++) {
      customChars.push(Array.from(this.cgram.subarray(slot * 8, slot * 8 + 8)));
    }

    return {
      lines,
      backlight: this.backlightOn,
      cursorCol,
      cursorRow,
      cursorVisible: cursorInView && this.cursorOn,
      blink: cursorInView && this.blinkOn,
      displayOn: this.displayOn,
      customChars,
      customCells,
    };
  }
}
