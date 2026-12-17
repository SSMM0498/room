import { describe, expect, it } from 'vitest';
import { buildCircuitTopology, solveCircuitDC } from '~/lib/arduino/circuit';
import { STARTER_MONTAGE } from '~/lib/arduino/examples';
import { nominalBaud, UNO_PIN_NAMES } from '~/lib/arduino/sim/core';
import { loadIntelHex } from '~/lib/arduino/sim/hex';
import { Lcd1602 } from '~/lib/arduino/sim/lcd';
import { compileCacheKey, consumeCompileQuota } from '~~/server/utils/arduino-compiler';
import { Bench, compileHex, exampleMontage } from './helpers';

describe('reproducibility', () => {
  it('the same montage and gestures give the same serial output, byte for byte', async () => {
    // A bouncing button on an interrupt and a floating analog input: everything
    // that draws on chance in the simulation.
    const montage = exampleMontage('ex-05-interrupt-counter');
    montage.parts.find(p => p.id === 'btn1')!.props!.bounce = true;
    montage.wires.push({ id: 'wf', from: 'uno:A3', to: 'bb1:j30', color: 'blue', bends: [] });
    montage.code.text = `volatile int count = 0;
void onPress() { count = count + 1; }
void setup() {
  Serial.begin(115200);
  pinMode(2, INPUT_PULLUP);
  attachInterrupt(digitalPinToInterrupt(2), onPress, FALLING);
}
void loop() {
  Serial.print(count);
  Serial.print(' ');
  Serial.println(analogRead(A3));
  delay(7);
}
`;
    const hex = await compileHex(montage.code.text);

    const run = () => {
      const bench = new Bench(montage, hex);
      for (let press = 0; press < 6; press++) {
        bench.run(37);
        bench.core.setButtonPressed('btn1', true);
        bench.run(23);
        bench.core.setButtonPressed('btn1', false);
      }
      bench.run(100);
      return bench.serialBytes;
    };

    const first = run();
    const second = run();
    expect(first.length).toBeGreaterThan(200);
    expect(second).toEqual(first);
    // The floating input does read noise, not a constant.
    const readings = new Set(new TextDecoder().decode(Uint8Array.from(first)).split('\n').map(l => l.split(' ')[1]));
    expect(readings.size).toBeGreaterThan(5);
  });

  it('the EEPROM survives from one launch to the next', async () => {
    const montage = exampleMontage('ex-01-blink');
    montage.code.text = `#include <EEPROM.h>
void setup() {
  Serial.begin(9600);
  byte launches = EEPROM.read(0);
  if (launches == 255) launches = 0;
  launches = launches + 1;
  EEPROM.write(0, launches);
  Serial.println(launches);
}
void loop() {}
`;
    const hex = await compileHex(montage.code.text);
    const eeprom = new Uint8Array(1024).fill(0xff);
    const launch = () => {
      const bench = new Bench(montage, hex, eeprom);
      bench.run(100);
      return bench.lastSerialLine;
    };
    expect(launch()).toBe('1');
    expect(launch()).toBe('2');
    expect(launch()).toBe('3');
  });

  it('text typed in the monitor reaches the program at the pace of the link', async () => {
    const montage = exampleMontage('ex-01-blink');
    montage.code.text = `void setup() { Serial.begin(9600); }
void loop() {
  if (Serial.available()) {
    String line = Serial.readStringUntil('\\n');
    Serial.print("recu: ");
    Serial.println(line);
  }
}
`;
    const bench = new Bench(montage, await compileHex(montage.code.text));
    bench.run(50);
    // Longer than the 64-byte receive buffer of the board: nothing may be lost.
    const sentence = 'abcdefghijklmnopqrstuvwxyz0123456789'.repeat(3);
    bench.core.serialWrite(new TextEncoder().encode(`${sentence}\n`));
    bench.run(400);
    expect(bench.lastSerialLine).toBe(`recu: ${sentence}`);
  });
});

describe('electricity', () => {
  const pinStates = (high: string[]) => Object.fromEntries(UNO_PIN_NAMES.map(pin => [
    pin,
    high.includes(pin) ? { mode: 'OUTPUT' as const, value: 1 } : { mode: 'INPUT' as const, value: 0 },
  ]));

  it('an LED behind 220 Ω draws about 11 mA and raises no warning', () => {
    const topo = buildCircuitTopology(STARTER_MONTAGE.parts, STARTER_MONTAGE.wires);
    const solve = solveCircuitDC(STARTER_MONTAGE.parts, topo, pinStates(['13']), 'fr');
    // (5 V - 2 V threshold) / (25 Ω pin + 20 Ω LED + 220 Ω)
    expect(solve.ledResults.led1!.currentMa).toBeCloseTo(11.3, 1);
    expect(solve.warnings).toEqual([]);

    const off = solveCircuitDC(STARTER_MONTAGE.parts, topo, pinStates([]), 'fr');
    expect(off.ledResults.led1!.currentMa).toBe(0);
  });

  it('the same LED without its resistor overloads itself and the pin', () => {
    const parts = STARTER_MONTAGE.parts.filter(p => p.id !== 'r1');
    const wires = [
      { id: 'w1', from: 'uno:13', to: 'bb1:a12', color: 'green', bends: [] },
      { id: 'w2', from: 'bb1:a13', to: 'uno:GND.1', color: 'black', bends: [] },
    ];
    const solve = solveCircuitDC(parts, buildCircuitTopology(parts, wires), pinStates(['13']), 'fr');
    expect(solve.ledResults.led1!.currentMa).toBeCloseTo(66.7, 0);
    expect(solve.warnings.map(w => w.id)).toEqual(['rt:pin-overload-13', 'rt:led-overcurrent-led1']);
  });
});

describe('16×2 display', () => {
  /** Sends one byte to the controller the way a backpack library does: two nibbles, E pulsed. */
  const send = (lcd: Lcd1602, value: number, data: boolean) => {
    for (const nibble of [value >> 4, value & 0x0f]) {
      const bits = (nibble << 4) | (data ? 0x01 : 0) | 0x08;
      lcd.writeExpander(bits | 0x04);
      lcd.writeExpander(bits);
    }
  };
  const init = (lcd: Lcd1602) => {
    for (const nibble of [0x3, 0x3, 0x3, 0x2]) {
      lcd.writeExpander((nibble << 4) | 0x04 | 0x08);
      lcd.writeExpander((nibble << 4) | 0x08);
    }
    send(lcd, 0x28, false); // two lines
    send(lcd, 0x0c, false); // display on
    send(lcd, 0x01, false); // clear
    send(lcd, 0x06, false); // left to right
  };
  const print = (lcd: Lcd1602, text: string) => {
    for (const char of text) send(lcd, char.charCodeAt(0), true);
  };

  it('prints on both lines and reports the cursor', () => {
    const lcd = new Lcd1602();
    init(lcd);
    print(lcd, 'Hi');
    send(lcd, 0x80 | 0x40 | 3, false); // setCursor(3, 1)
    print(lcd, 'ok');
    send(lcd, 0x0e, false); // cursor on

    const view = lcd.view();
    expect(view.lines).toEqual(['Hi              ', '   ok           ']);
    expect(view.backlight).toBe(true);
    expect([view.cursorCol, view.cursorRow, view.cursorVisible]).toEqual([5, 1, true]);
  });

  it('keeps custom characters and shows where they are', () => {
    const lcd = new Lcd1602();
    init(lcd);
    const heart = [0x00, 0x0a, 0x1f, 0x1f, 0x0e, 0x04, 0x00, 0x00];
    send(lcd, 0x40 | (2 << 3), false); // createChar(2, heart)
    for (const row of heart) send(lcd, row, true);
    send(lcd, 0x80, false);
    send(lcd, 2, true);

    const view = lcd.view();
    expect(view.customChars[2]).toEqual(heart);
    expect(view.customCells[0][0]).toBe(2);
    expect(view.customCells[0][1]).toBe(-1);
  });

  it('shows nothing while the display is off, and scrolls', () => {
    const lcd = new Lcd1602();
    init(lcd);
    print(lcd, 'abc');
    send(lcd, 0x18, false); // scrollDisplayLeft
    expect(lcd.view().lines[0]).toBe('bc              ');
    send(lcd, 0x08, false); // noDisplay
    expect(lcd.view().lines[0]).toBe('                ');
  });
});

describe('program loader', () => {
  it('reads Intel HEX records', () => {
    const flash = new Uint8Array(32);
    const loaded = loadIntelHex(':040000000C945C00FC\n:02000400FACE2A\n:00000001FF\n', flash);
    expect(loaded).toBe(6);
    expect(Array.from(flash.subarray(0, 6))).toEqual([0x0c, 0x94, 0x5c, 0x00, 0xfa, 0xce]);
  });

  it('refuses a program larger than the memory', () => {
    expect(() => loadIntelHex(':0400FE000C945C00FE\n', new Uint8Array(16))).toThrow();
  });
});

describe('compilation quota and cache key', () => {
  it('allows the limit per minute, then says how long to wait', () => {
    const start = 1_000_000;
    for (let i = 0; i < 10; i++) {
      expect(consumeCompileQuota('ip:test-quota', 10, start + i * 1000).allowed).toBe(true);
    }
    const refused = consumeCompileQuota('ip:test-quota', 10, start + 10_000);
    expect(refused.allowed).toBe(false);
    expect(refused.retryAfterSeconds).toBe(50);
    // Another visitor is not affected, and the window slides.
    expect(consumeCompileQuota('ip:someone-else', 10, start + 10_000).allowed).toBe(true);
    expect(consumeCompileQuota('ip:test-quota', 10, start + 60_500).allowed).toBe(true);
  });

  it('changes with the board, the toolchain and the sketch', () => {
    const key = compileCacheKey('uno', 'tools@1', 'void setup(){}');
    expect(key).toMatch(/^[0-9a-f]{64}$/);
    expect(compileCacheKey('uno', 'tools@1', 'void setup(){}')).toBe(key);
    expect(compileCacheKey('uno', 'tools@2', 'void setup(){}')).not.toBe(key);
    expect(compileCacheKey('uno', 'tools@1', 'void setup(){ }')).not.toBe(key);
  });
});

describe('serial speed shown by the monitor', () => {
  it('reports the standard speed the divider stands for', () => {
    expect(nominalBaud(9615)).toBe(9600); // Serial.begin(9600) on a 16 MHz board
    expect(nominalBaud(117647)).toBe(115200);
    expect(nominalBaud(57143)).toBe(57600);
    expect(nominalBaud(31250)).toBe(31250); // not a standard speed: left as is
  });
});
