import type {
  ArduinoPart,
  ArduinoPartType,
  ComponentCatalogItem,
  PinDefinition,
  RotationDeg,
} from '~/types/arduino';

/** Visual pixel pitch per 2.54mm grid step at 100% zoom. */
export const GRID_PX = 16;

export const MAX_PARTS = 60;
export const MAX_WIRES = 120;
export const MAX_MONTAGE_BYTES = 200 * 1024;
export const MAX_CODE_BYTES = 100 * 1024;

export const WIRE_PALETTE = [
  '#22c55e', // green
  '#3b82f6', // blue
  '#eab308', // yellow
  '#f97316', // orange
  '#a855f7', // purple
  '#06b6d4', // cyan
  '#ec4899', // pink
  '#ffffff', // white
];

/**
 * Arduino Uno R3 pin footprint in integer 2.54mm grid steps relative to origin (0,0).
 * Top header: SCL..8..0 (right-to-left or left-to-right standard Uno layout)
 * Bottom header: IOREF..5V..GND..A0..A5
 */
export const UNO_PINS: PinDefinition[] = [
  // Top header (left to right on Uno SVG, y = 0)
  { name: 'SCL', label: 'SCL (A5)', dx: 6, dy: 0, kind: 'inert' },
  { name: 'SDA', label: 'SDA (A4)', dx: 7, dy: 0, kind: 'inert' },
  { name: 'AREF', label: 'AREF', dx: 8, dy: 0, kind: 'inert' },
  { name: 'GND.1', label: 'GND', dx: 9, dy: 0, kind: 'ground' },
  { name: '13', label: 'D13 (LED)', dx: 10, dy: 0, kind: 'digital' },
  { name: '12', label: 'D12', dx: 11, dy: 0, kind: 'digital' },
  { name: '11', label: 'D11 (~PWM)', dx: 12, dy: 0, kind: 'digital' },
  { name: '10', label: 'D10 (~PWM)', dx: 13, dy: 0, kind: 'digital' },
  { name: '9', label: 'D9 (~PWM)', dx: 14, dy: 0, kind: 'digital' },
  { name: '8', label: 'D8', dx: 15, dy: 0, kind: 'digital' },
  // Small gap between D8 and D7 (standard Uno 0.16" offset snapped to 1 grid step)
  { name: '7', label: 'D7', dx: 17, dy: 0, kind: 'digital' },
  { name: '6', label: 'D6 (~PWM)', dx: 18, dy: 0, kind: 'digital' },
  { name: '5', label: 'D5 (~PWM)', dx: 19, dy: 0, kind: 'digital' },
  { name: '4', label: 'D4', dx: 20, dy: 0, kind: 'digital' },
  { name: '3', label: 'D3 (~PWM/INT1)', dx: 21, dy: 0, kind: 'digital' },
  { name: '2', label: 'D2 (INT0)', dx: 22, dy: 0, kind: 'digital' },
  { name: '1', label: 'D1 (TX)', dx: 23, dy: 0, kind: 'digital' },
  { name: '0', label: 'D0 (RX)', dx: 24, dy: 0, kind: 'digital' },

  // Bottom header (y = 18)
  { name: 'IOREF', label: 'IOREF', dx: 9, dy: 18, kind: 'inert' },
  { name: 'RESET', label: 'RESET', dx: 10, dy: 18, kind: 'inert' },
  { name: '3.3V', label: '3.3V', dx: 11, dy: 18, kind: 'power' },
  { name: '5V', label: '5V', dx: 12, dy: 18, kind: 'power' },
  { name: 'GND.2', label: 'GND', dx: 13, dy: 18, kind: 'ground' },
  { name: 'GND.3', label: 'GND', dx: 14, dy: 18, kind: 'ground' },
  { name: 'VIN', label: 'VIN', dx: 15, dy: 18, kind: 'inert' },

  // Analog header (y = 18)
  { name: 'A0', label: 'A0', dx: 19, dy: 18, kind: 'analog' },
  { name: 'A1', label: 'A1', dx: 20, dy: 18, kind: 'analog' },
  { name: 'A2', label: 'A2', dx: 21, dy: 18, kind: 'analog' },
  { name: 'A3', label: 'A3', dx: 22, dy: 18, kind: 'analog' },
  { name: 'A4', label: 'A4 (SDA)', dx: 23, dy: 18, kind: 'analog' },
  { name: 'A5', label: 'A5 (SCL)', dx: 24, dy: 18, kind: 'analog' },
];

/**
 * Generates the 400 holes of a standard half+ breadboard.
 * Origin (0, 0) is hole a1, matching the Phase 1 spec JSON example:
 * - Rows 1..30 along dx = 0..29
 * - a..e at dy = 0..4, central groove at dy = 5, f..j at dy = 6..10
 * - Top rails tp/tn at dy = -3 / -2 (25 holes grouped in 5s across dx = 2..27)
 * - Bottom rails bp/bn at dy = 12 / 13
 */
export function buildBreadboardPins(): PinDefinition[] {
  const pins: PinDefinition[] = [];
  const topRows = ['a', 'b', 'c', 'd', 'e'];
  const botRows = ['f', 'g', 'h', 'i', 'j'];

  for (let col = 1; col <= 30; col++) {
    const dx = col - 1;
    topRows.forEach((letter, idx) => {
      pins.push({ name: `${letter}${col}`, label: `${letter}${col}`, dx, dy: idx, kind: 'passive' });
    });
    botRows.forEach((letter, idx) => {
      pins.push({ name: `${letter}${col}`, label: `${letter}${col}`, dx, dy: 6 + idx, kind: 'passive' });
    });
  }

  // 25 rail holes per rail: 5 groups of 5 holes separated by 1 step gap.
  // Spans dx 1..29 so the holes stay within the board body (right edge ≈ 29.8).
  const railHoleDx = (n: number): number => {
    const idx = n - 1; // 0..24
    const group = Math.floor(idx / 5);
    return 1 + idx + group;
  };

  for (let n = 1; n <= 25; n++) {
    const dx = railHoleDx(n);
    pins.push({ name: `tp${n}`, label: `+ Top ${n}`, dx, dy: -3, kind: 'power' });
    pins.push({ name: `tn${n}`, label: `- Top ${n}`, dx, dy: -2, kind: 'ground' });
    pins.push({ name: `bp${n}`, label: `+ Bot ${n}`, dx, dy: 12, kind: 'power' });
    pins.push({ name: `bn${n}`, label: `- Bot ${n}`, dx, dy: 13, kind: 'ground' });
  }

  return pins;
}

export const BREADBOARD_PINS = buildBreadboardPins();

export const COMPONENT_CATALOG: ComponentCatalogItem[] = [
  {
    type: 'breadboard-400',
    nameFr: "Plaque d'essai 400 pts",
    nameEn: 'Breadboard 400 pts',
    category: 'board',
    defaultProps: {},
    pins: BREADBOARD_PINS,
  },
  {
    type: 'led',
    nameFr: 'LED',
    nameEn: 'LED',
    category: 'output',
    defaultProps: { color: 'red' },
    pins: [
      { name: 'A', label: 'Anode (+)', dx: 0, dy: 0, kind: 'passive' },
      { name: 'C', label: 'Cathode (−)', dx: 1, dy: 0, kind: 'passive' },
    ],
  },
  {
    type: 'led-rgb',
    nameFr: 'LED RGB',
    nameEn: 'RGB LED',
    category: 'output',
    defaultProps: { common: 'cathode' },
    pins: [
      { name: 'R', label: 'Rouge (R)', dx: 0, dy: 0, kind: 'passive' },
      { name: 'COM', label: 'Commune', dx: 1, dy: 0, kind: 'passive' },
      { name: 'G', label: 'Verte (G)', dx: 2, dy: 0, kind: 'passive' },
      { name: 'B', label: 'Bleue (B)', dx: 3, dy: 0, kind: 'passive' },
    ],
  },
  {
    type: 'resistor',
    nameFr: 'Résistance',
    nameEn: 'Resistor',
    category: 'passive',
    defaultProps: { ohms: 220 },
    pins: [
      { name: '1', label: 'Patte 1', dx: 0, dy: 0, kind: 'passive' },
      { name: '2', label: 'Patte 2', dx: 4, dy: 0, kind: 'passive' },
    ],
  },
  {
    type: 'pushbutton',
    nameFr: 'Bouton poussoir',
    nameEn: 'Pushbutton',
    category: 'input',
    defaultProps: { color: 'blue', bounce: false },
    pins: [
      { name: '1.l', label: '1 gauche', dx: 0, dy: 0, kind: 'passive' },
      { name: '2.l', label: '2 gauche', dx: 2, dy: 0, kind: 'passive' },
      { name: '1.r', label: '1 droite', dx: 0, dy: 2, kind: 'passive' },
      { name: '2.r', label: '2 droite', dx: 2, dy: 2, kind: 'passive' },
    ],
  },
  {
    type: 'potentiometer',
    nameFr: 'Potentiomètre',
    nameEn: 'Potentiometer',
    category: 'input',
    defaultProps: { ohms: 10000, value: 0.5 },
    pins: [
      { name: 'GND', label: 'Extrémité 1', dx: 0, dy: 0, kind: 'passive' },
      { name: 'SIG', label: 'Curseur', dx: 1, dy: 0, kind: 'passive' },
      { name: 'VCC', label: 'Extrémité 2', dx: 2, dy: 0, kind: 'passive' },
    ],
  },
  {
    type: 'buzzer',
    nameFr: 'Buzzer piézo',
    nameEn: 'Piezo Buzzer',
    category: 'output',
    defaultProps: {},
    pins: [
      { name: '+', label: '+', dx: 0, dy: 0, kind: 'passive' },
      { name: '-', label: '−', dx: 2, dy: 0, kind: 'passive' },
    ],
  },
  {
    type: 'photoresistor',
    nameFr: 'Photorésistance',
    nameEn: 'Photoresistor (LDR)',
    category: 'sensor',
    defaultProps: { light: 50 },
    pins: [
      { name: '1', label: 'Patte 1', dx: 0, dy: 0, kind: 'passive' },
      { name: '2', label: 'Patte 2', dx: 2, dy: 0, kind: 'passive' },
    ],
  },
  {
    type: 'tmp36',
    nameFr: 'Capteur TMP36',
    nameEn: 'TMP36 Temp Sensor',
    category: 'sensor',
    defaultProps: { tempC: 25 },
    pins: [
      { name: '+Vs', label: '+Vs', dx: 0, dy: 0, kind: 'power' },
      { name: 'Vout', label: 'Vout', dx: 1, dy: 0, kind: 'signal' },
      { name: 'GND', label: 'GND', dx: 2, dy: 0, kind: 'ground' },
    ],
  },
  {
    type: 'servo',
    nameFr: 'Servomoteur SG90',
    nameEn: 'SG90 Servo',
    category: 'output',
    defaultProps: { angle: 0 },
    pins: [
      { name: 'GND', label: 'GND (Marron)', dx: 0, dy: 0, kind: 'ground' },
      { name: 'V+', label: 'V+ (Rouge)', dx: 1, dy: 0, kind: 'power' },
      { name: 'SIG', label: 'Signal (Orange)', dx: 2, dy: 0, kind: 'signal' },
    ],
  },
  {
    type: 'hc-sr04',
    nameFr: 'Capteur HC-SR04',
    nameEn: 'HC-SR04 Ultrasonic',
    category: 'sensor',
    defaultProps: { distanceCm: 100 },
    pins: [
      { name: 'VCC', label: 'VCC', dx: 0, dy: 0, kind: 'power' },
      { name: 'Trig', label: 'Trig', dx: 1, dy: 0, kind: 'signal' },
      { name: 'Echo', label: 'Echo', dx: 2, dy: 0, kind: 'signal' },
      { name: 'GND', label: 'GND', dx: 3, dy: 0, kind: 'ground' },
    ],
  },
  {
    type: 'lcd-1602-i2c',
    nameFr: 'Écran LCD 16×2 I2C',
    nameEn: 'LCD 16×2 I2C',
    category: 'output',
    defaultProps: { address: '0x27' },
    pins: [
      { name: 'GND', label: 'GND', dx: 0, dy: 0, kind: 'ground' },
      { name: 'VCC', label: 'VCC', dx: 1, dy: 0, kind: 'power' },
      { name: 'SDA', label: 'SDA', dx: 2, dy: 0, kind: 'signal' },
      { name: 'SCL', label: 'SCL', dx: 3, dy: 0, kind: 'signal' },
    ],
  },
  {
    type: 'seg7',
    nameFr: 'Afficheur 7 segments',
    nameEn: '7-Segment Display',
    category: 'output',
    defaultProps: {},
    pins: [
      { name: 'a', label: 'Segment a', dx: 0, dy: 0, kind: 'signal' },
      { name: 'b', label: 'Segment b', dx: 1, dy: 0, kind: 'signal' },
      { name: 'c', label: 'Segment c', dx: 2, dy: 0, kind: 'signal' },
      { name: 'd', label: 'Segment d', dx: 3, dy: 0, kind: 'signal' },
      { name: 'e', label: 'Segment e', dx: 4, dy: 0, kind: 'signal' },
      { name: 'f', label: 'Segment f', dx: 5, dy: 0, kind: 'signal' },
      { name: 'g', label: 'Segment g', dx: 6, dy: 0, kind: 'signal' },
      { name: 'dp', label: 'Point', dx: 7, dy: 0, kind: 'signal' },
      { name: 'COM', label: 'Commun (GND)', dx: 8, dy: 0, kind: 'ground' },
    ],
  },
  {
    type: 'relay',
    nameFr: 'Module relais',
    nameEn: 'Relay Module',
    category: 'output',
    defaultProps: {},
    pins: [
      { name: 'IN', label: 'IN (signal)', dx: 0, dy: 0, kind: 'signal' },
      { name: 'VCC', label: 'VCC', dx: 1, dy: 0, kind: 'power' },
      { name: 'GND', label: 'GND', dx: 2, dy: 0, kind: 'ground' },
      { name: 'COM', label: 'Commun', dx: 4, dy: 0, kind: 'passive' },
      { name: 'NO', label: 'Normalement ouvert', dx: 5, dy: 0, kind: 'passive' },
      { name: 'NC', label: 'Normalement fermé', dx: 6, dy: 0, kind: 'passive' },
    ],
  },
  {
    type: 'dc-motor',
    nameFr: 'Moteur CC',
    nameEn: 'DC Motor',
    category: 'output',
    defaultProps: {},
    pins: [
      { name: '+', label: 'Borne +', dx: 0, dy: 0, kind: 'passive' },
      { name: '-', label: 'Borne −', dx: 1, dy: 0, kind: 'passive' },
    ],
  },
  {
    type: 'battery',
    nameFr: 'Pile',
    nameEn: 'Battery',
    category: 'power',
    defaultProps: { volts: 9 },
    pins: [
      { name: '-', label: 'Borne −', dx: 0, dy: 0, kind: 'ground' },
      { name: '+', label: 'Borne +', dx: 2, dy: 0, kind: 'power' },
    ],
  },
  {
    type: 'multimeter',
    nameFr: 'Multimètre',
    nameEn: 'Multimeter',
    category: 'power',
    defaultProps: { dial: 0 },
    pins: [
      { name: 'COM', label: 'COM (noir)', dx: 0, dy: 0, kind: 'passive' },
      { name: 'V', label: 'V Ω mA (rouge)', dx: 3, dy: 0, kind: 'passive' },
    ],
  },
  {
    type: 'switch',
    nameFr: 'Interrupteur',
    nameEn: 'Switch',
    category: 'input',
    defaultProps: { value: 0 },
    pins: [
      { name: '1', label: 'Contact 1', dx: 0, dy: 0, kind: 'passive' },
      { name: 'C', label: 'Commun', dx: 1, dy: 0, kind: 'passive' },
      { name: '2', label: 'Contact 2', dx: 2, dy: 0, kind: 'passive' },
    ],
  },
  {
    type: 'diode',
    nameFr: 'Diode',
    nameEn: 'Diode',
    category: 'power',
    defaultProps: {},
    pins: [
      { name: 'A', label: 'Anode (+)', dx: 0, dy: 0, kind: 'passive' },
      { name: 'K', label: 'Cathode (anneau)', dx: 4, dy: 0, kind: 'passive' },
    ],
  },
  {
    type: 'zener',
    nameFr: 'Diode Zener',
    nameEn: 'Zener Diode',
    category: 'power',
    defaultProps: { volts: 5.1 },
    pins: [
      { name: 'A', label: 'Anode', dx: 0, dy: 0, kind: 'passive' },
      { name: 'K', label: 'Cathode (anneau)', dx: 4, dy: 0, kind: 'passive' },
    ],
  },
  {
    type: 'capacitor',
    nameFr: 'Condensateur',
    nameEn: 'Capacitor',
    category: 'power',
    defaultProps: { uf: 100 },
    pins: [
      { name: '+', label: '+', dx: 0, dy: 0, kind: 'passive' },
      { name: '-', label: '−', dx: 2, dy: 0, kind: 'passive' },
    ],
  },
  {
    type: 'npn',
    nameFr: 'Transistor NPN',
    nameEn: 'NPN Transistor',
    category: 'power',
    defaultProps: {},
    pins: [
      { name: 'E', label: 'Émetteur (E)', dx: 0, dy: 0, kind: 'passive' },
      { name: 'B', label: 'Base (B)', dx: 1, dy: 0, kind: 'passive' },
      { name: 'C', label: 'Collecteur (C)', dx: 2, dy: 0, kind: 'passive' },
    ],
  },
  {
    type: 'mosfet',
    nameFr: 'Transistor MOSFET',
    nameEn: 'MOSFET Transistor',
    category: 'power',
    defaultProps: {},
    pins: [
      { name: 'G', label: 'Grille (G)', dx: 0, dy: 0, kind: 'passive' },
      { name: 'D', label: 'Drain (D)', dx: 1, dy: 0, kind: 'passive' },
      { name: 'S', label: 'Source (S)', dx: 2, dy: 0, kind: 'passive' },
    ],
  },
  {
    type: 'regulator',
    nameFr: 'Régulateur de tension',
    nameEn: 'Voltage Regulator',
    category: 'power',
    defaultProps: { volts: 5 },
    pins: [
      { name: 'IN', label: 'Entrée (IN)', dx: 0, dy: 0, kind: 'passive' },
      { name: 'GND', label: 'GND', dx: 1, dy: 0, kind: 'passive' },
      { name: 'OUT', label: 'Sortie (OUT)', dx: 2, dy: 0, kind: 'passive' },
    ],
  },
  {
    type: 'relay-coil',
    nameFr: 'Relais',
    nameEn: 'Relay',
    category: 'output',
    defaultProps: {},
    pins: [
      { name: 'A1', label: 'Bobine 1', dx: 0, dy: 0, kind: 'passive' },
      { name: 'A2', label: 'Bobine 2', dx: 2, dy: 0, kind: 'passive' },
      { name: 'COM', label: 'Commun', dx: 4, dy: 0, kind: 'passive' },
      { name: 'NO', label: 'Normalement ouvert', dx: 6, dy: 0, kind: 'passive' },
      { name: 'NC', label: 'Normalement fermé', dx: 8, dy: 0, kind: 'passive' },
    ],
  },
];

export function getPartPins(type: ArduinoPartType): PinDefinition[] {
  if (type === 'arduino-uno') return UNO_PINS;
  const found = COMPONENT_CATALOG.find(c => c.type === type);
  return found ? found.pins : [];
}

export function getCatalogItem(type: ArduinoPartType): ComponentCatalogItem | undefined {
  return COMPONENT_CATALOG.find(c => c.type === type);
}

export function rotateOffset(dx: number, dy: number, rot: RotationDeg): [number, number] {
  switch (rot) {
    case 90:
      return [-dy, dx];
    case 180:
      return [-dx, -dy];
    case 270:
      return [dy, -dx];
    default:
      return [dx, dy];
  }
}

export function getPartPinWorldPositions(
  part: ArduinoPart,
): Array<PinDefinition & { ref: string; wx: number; wy: number }> {
  const pins = getPartPins(part.type);
  return pins.map((pin) => {
    const [rx, ry] = rotateOffset(pin.dx, pin.dy, part.rot);
    return {
      ...pin,
      ref: `${part.id}:${pin.name}`,
      wx: part.x + rx,
      wy: part.y + ry,
    };
  });
}

export function getPinWorldPosition(
  parts: ArduinoPart[],
  pinRef: string,
): { x: number; y: number } | null {
  const sep = pinRef.indexOf(':');
  if (sep === -1) return null;
  const partId = pinRef.slice(0, sep);
  const pinName = pinRef.slice(sep + 1);
  const part = parts.find(p => p.id === partId);
  if (!part) return null;
  const pin = getPartPins(part.type).find(p => p.name === pinName);
  if (!pin) return null;
  const [rx, ry] = rotateOffset(pin.dx, pin.dy, part.rot);
  return { x: part.x + rx, y: part.y + ry };
}

/** Standard 4-band resistor color codes (digits 0-9 + multiplier + gold tolerance). */
const DIGIT_COLORS = [
  '#111827', // 0 black
  '#78350f', // 1 brown
  '#dc2626', // 2 red
  '#ea580c', // 3 orange
  '#eab308', // 4 yellow
  '#16a34a', // 5 green
  '#2563eb', // 6 blue
  '#9333ea', // 7 violet
  '#6b7280', // 8 gray
  '#f8fafc', // 9 white
];

export function getResistorBands(ohms: number): [string, string, string, string] {
  const clamped = Math.max(1, Math.min(10_000_000, Math.round(ohms)));
  if (clamped < 10) {
    return [DIGIT_COLORS[0]!, DIGIT_COLORS[clamped]!, '#d97706', '#d97706'];
  }
  const str = String(clamped);
  const d1 = Number(str[0] ?? 1);
  const d2 = Number(str[1] ?? 0);
  const mult = Math.max(0, Math.min(6, str.length - 2));
  return [
    DIGIT_COLORS[d1] ?? '#78350f',
    DIGIT_COLORS[d2] ?? '#111827',
    DIGIT_COLORS[mult] ?? '#78350f',
    '#d97706', // 5% gold
  ];
}

export function formatOhms(ohms: number): string {
  if (ohms >= 1_000_000) return `${(ohms / 1_000_000).toFixed(ohms % 1_000_000 === 0 ? 0 : 1)} MΩ`;
  if (ohms >= 1_000) return `${(ohms / 1_000).toFixed(ohms % 1_000 === 0 ? 0 : 1)} kΩ`;
  return `${ohms} Ω`;
}

export function getPartLocalBounds(type: ArduinoPartType): { x: number; y: number; w: number; h: number } {
  switch (type) {
    case 'arduino-uno':
      return { x: -18, y: -10, w: 28 * GRID_PX, h: 19.5 * GRID_PX };
    case 'breadboard-400':
      return { x: -0.8 * GRID_PX, y: -3.8 * GRID_PX, w: 30.6 * GRID_PX, h: 17.6 * GRID_PX };
    case 'lcd-1602-i2c':
      return { x: -16, y: -82, w: 184, h: 86 };
    case 'servo':
      return { x: -10, y: -60, w: 2 * GRID_PX + 20, h: 64 };
    case 'hc-sr04':
      return { x: -12, y: -58, w: 3 * GRID_PX + 24, h: 62 };
    case 'pushbutton':
      return { x: -4, y: -4, w: 2 * GRID_PX + 8, h: 2 * GRID_PX + 8 };
    case 'seg7':
      return { x: -8, y: -58, w: 9 * GRID_PX, h: 62 };
    case 'relay':
      return { x: -8, y: -42, w: 7 * GRID_PX, h: 46 };
    case 'dc-motor':
      return { x: -10, y: -48, w: 2 * GRID_PX + 20, h: 52 };
    case 'battery':
      return { x: -14, y: -84, w: 2 * GRID_PX + 28, h: 90 };
    case 'multimeter':
      return { x: -28, y: -148, w: 3 * GRID_PX + 56, h: 164 };
    case 'switch':
      return { x: -9, y: -26, w: 2 * GRID_PX + 18, h: 32 };
    case 'diode':
    case 'zener':
      return { x: -4, y: -20, w: 4 * GRID_PX + 8, h: 32 };
    case 'capacitor':
      return { x: -4, y: -52, w: 2 * GRID_PX + 8, h: 58 };
    case 'npn':
      return { x: -5, y: -36, w: 2 * GRID_PX + 10, h: 42 };
    case 'mosfet':
    case 'regulator':
      return { x: -9, y: -58, w: 2 * GRID_PX + 18, h: 64 };
    case 'relay-coil':
      return { x: -9, y: -56, w: 8 * GRID_PX + 18, h: 62 };
    default:
      return { x: -8, y: -32, w: 4.5 * GRID_PX, h: 40 };
  }
}

export function getPartWorldBounds(part: ArduinoPart): { x: number; y: number; w: number; h: number } {
  const b = getPartLocalBounds(part.type);
  const corners: [number, number][] = [
    [b.x, b.y],
    [b.x + b.w, b.y],
    [b.x + b.w, b.y + b.h],
    [b.x, b.y + b.h],
  ];
  const rad = (part.rot * Math.PI) / 180;
  const cos = Math.round(Math.cos(rad));
  const sin = Math.round(Math.sin(rad));
  const ox = part.x * GRID_PX;
  const oy = part.y * GRID_PX;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [cx, cy] of corners) {
    const wx = ox + cx * cos - cy * sin;
    const wy = oy + cx * sin + cy * cos;
    minX = Math.min(minX, wx);
    minY = Math.min(minY, wy);
    maxX = Math.max(maxX, wx);
    maxY = Math.max(maxY, wy);
  }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}
