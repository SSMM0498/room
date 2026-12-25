import type { DesignItem, Vec3 } from '../../types/design';
import { rotationOf, round } from './model';

/**
 * Electronic parts at their real size, to design around: a template is shown in
 * the model and never printed. Each is described with the shapes of the
 * workshop, in its own frame, centred on the origin, lying as it is mounted in
 * an enclosure (board flat, components up, long side along X).
 *
 * The lengths below are written from whatever origin reads best against the
 * source drawing; `centred` then moves everything so that the box of the parts
 * is centred, and measures `size`.
 */

export interface TemplateOpening {
  /** Unique inside the template. */
  id: string;
  nameFr: string;
  nameEn: string;
  /** A shape, in the template's frame, that digs the passage this part needs through a wall or a floor. */
  shape: { kind: 'box' | 'cylinder'; size: Vec3; pos: Vec3; rot: Vec3 };
}

export interface DesignTemplate {
  ref: string;
  nameFr: string;
  nameEn: string;
  /** The part of the Arduino workshop it stands for (`ArduinoPartType`), if any. */
  part?: string;
  /** The room it takes: what `parts` fill. */
  size: Vec3;
  /** What it is made of. Ids are only unique inside the template. */
  parts: DesignItem[];
  openings: TemplateOpening[];
}

const BLUE = '#3b82f6';
const RED = '#ef4444';
const GREY = '#64748b';
const LIGHT = '#e5e7eb';
const BLACK = '#1f2937';
const PCB = '#14b8a6';
const GOLD = '#f59e0b';

/** Room left on each side of a connector or a body that goes through a wall. */
const CLEARANCE = 0.5;

/** A range along one axis: from, to. */
type Span = [number, number];

const lengthOf = ([from, to]: Span) => round(to - from);
const middleOf = ([from, to]: Span) => (from + to) / 2;

function box(id: string, x: Span, y: Span, z: Span, color: string): DesignItem {
  return {
    id,
    kind: 'box',
    size: [lengthOf(x), lengthOf(y), lengthOf(z)],
    pos: [middleOf(x), middleOf(y), middleOf(z)],
    rot: [0, 0, 0],
    color,
  };
}

/** A cylinder standing along Z. */
function cylinder(id: string, diameter: number, at: [number, number], z: Span, color: string): DesignItem {
  return {
    id,
    kind: 'cylinder',
    size: [diameter, diameter, lengthOf(z)],
    pos: [at[0], at[1], middleOf(z)],
    rot: [0, 0, 0],
    color,
  };
}

function drill(id: string, diameter: number, at: [number, number], z: Span): DesignItem {
  const { color: _, ...shape } = cylinder(id, diameter, at, z, GREY);
  return { ...shape, hole: true };
}

function boxOpening(id: string, nameFr: string, nameEn: string, x: Span, y: Span, z: Span): TemplateOpening {
  const { size, pos, rot } = box(id, x, y, z, GREY);
  return { id, nameFr, nameEn, shape: { kind: 'box', size, pos, rot } };
}

function roundOpening(id: string, nameFr: string, nameEn: string, diameter: number, at: [number, number], z: Span): TemplateOpening {
  const { size, pos, rot } = cylinder(id, diameter, at, z, GREY);
  return { id, nameFr, nameEn, shape: { kind: 'cylinder', size, pos, rot } };
}

function screwOpenings(diameter: number, at: Array<[number, number]>, z: Span): TemplateOpening[] {
  return at.map((centre, i) => roundOpening(`screw-${i + 1}`, `Vis ${i + 1}`, `Screw ${i + 1}`, diameter, centre, z));
}

/** Centres the box of the solids on the origin, and takes its size. */
function centred(template: Omit<DesignTemplate, 'size'>): DesignTemplate {
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const part of template.parts) {
    if (part.hole) continue;
    const turn = rotationOf(part.rot);
    for (let axis = 0; axis < 3; axis++) {
      // Exact for what is used here: boxes, and cylinders and spheres turned by quarters.
      const half = turn[axis]!.reduce((sum, value, i) => sum + Math.abs(value) * part.size[i]!, 0) / 2;
      min[axis] = Math.min(min[axis]!, part.pos[axis]! - half);
      max[axis] = Math.max(max[axis]!, part.pos[axis]! + half);
    }
  }
  const centre = min.map((value, axis) => (value + max[axis]!) / 2) as Vec3;
  const move = (pos: Vec3): Vec3 => pos.map((value, axis) => Math.round((value - centre[axis]!) * 1000) / 1000) as Vec3;
  return {
    ...template,
    size: max.map((value, axis) => round(value - min[axis]!)) as Vec3,
    parts: template.parts.map(part => ({ ...part, pos: move(part.pos) })),
    openings: template.openings.map(opening => ({ ...opening, shape: { ...opening.shape, pos: move(opening.shape.pos) } })),
  };
}

// ------------------------------------------------------------------ Arduino Uno R3
// Sources: Arduino UNO R3 datasheet A000066, "Board outline & mounting holes"
// (holes: diameter 3.2, at 15.24/50.8, 66.04/35.56, 66.04/7.62 and about
// 13.97/2.54 from the corner under the USB side); KiCad footprint
// Module:Arduino_UNO_R3_WithMountingHoles (same holes, 68.58 x 53.34 outline,
// USB and jack outlines, header pin positions).
// not confirmed: USB and jack height 11, header height 8.5 (enclosure guides,
// speakcad.com), PCB thickness 1.6, the block of other components. The solder
// pins under the board are not drawn.
const unoHoles: Array<[number, number]> = [[13.97, 2.54], [15.24, 50.8], [66.04, 35.56], [66.04, 7.62]];
const usb = { x: [-6.35, 9.53] as Span, y: [32.38, 43.81] as Span, z: [1.6, 12.6] as Span };
const jack = { x: [-1.9, 11.43] as Span, y: [3.18, 12.07] as Span, z: [1.6, 12.6] as Span };
const wider = ([from, to]: Span): Span => [from - CLEARANCE, to + CLEARANCE];

const arduinoUno = centred({
  ref: 'arduino-uno',
  nameFr: 'Arduino Uno R3',
  nameEn: 'Arduino Uno R3',
  part: 'arduino-uno',
  parts: [
    box('pcb', [0, 68.58], [0, 53.34], [0, 1.6], PCB),
    ...unoHoles.map((at, i) => drill(`hole-${i + 1}`, 3.2, at, [-1, 2.6])),
    box('usb', usb.x, usb.y, usb.z, LIGHT),
    box('jack', jack.x, jack.y, jack.z, BLACK),
    box('header-power', [26.67, 64.77], [1.27, 3.81], [1.6, 10.1], BLACK),
    box('header-digital', [17.53, 64.77], [49.53, 52.07], [1.6, 10.1], BLACK),
    box('chips', [20, 60], [10, 40], [1.6, 4.6], GREY),
  ],
  openings: [
    // Down to 12 mm under the board.
    ...screwOpenings(3.2, unoHoles, [-12, 1.6]),
    // 15 mm past the face of the connector, back to the edge of the board.
    boxOpening('usb', 'Prise USB', 'USB socket', [usb.x[0] - 15, 0], wider(usb.y), wider(usb.z)),
    boxOpening('jack', 'Prise d\'alimentation', 'Power jack', [jack.x[0] - 15, 0], wider(jack.y), wider(jack.z)),
  ],
});

// ------------------------------------------------------------------ Breadboard, 400 points
// Sources: Adafruit product 64 (82.6 x 55, 9.3 thick with its adhesive foam);
// close to BusBoard BB400 (84.0 x 54.3, DigiKey). Sizes vary between makers.
const breadboard = centred({
  ref: 'breadboard-400',
  nameFr: 'Plaque d\'essai 400 points',
  nameEn: '400-point breadboard',
  part: 'breadboard-400',
  parts: [box('block', [0, 82.6], [0, 55], [0, 9.3], LIGHT)],
  openings: [],
});

// ------------------------------------------------------------------ SG90 servo
// Source: Tower Pro dimension drawing, as reproduced in the Rotorama SG90 manual
// (body 22.7 x 12.2, 32.3 over the tabs, 27 to the top of the gear box, 30.3 to
// the top of the shaft, 17 under the tabs). Tab holes: KapyCAD (27.5 to 28 apart).
// not confirmed: case height 22.7, tab thickness 2.5, hole diameter 2.3, hole
// spacing 27.8, gear boss and shaft diameters, shaft 6.1 from the end of the body.
// The cable is not drawn.
const servoHoles: Array<[number, number]> = [[-13.9, 0], [13.9, 0]];

const servo = centred({
  ref: 'servo-sg90',
  nameFr: 'Servomoteur SG90',
  nameEn: 'SG90 servo',
  part: 'servo',
  parts: [
    box('body', [-11.35, 11.35], [-6.1, 6.1], [0, 22.7], BLUE),
    box('tabs', [-16.15, 16.15], [-6.1, 6.1], [17, 19.5], BLUE),
    ...servoHoles.map((at, i) => drill(`hole-${i + 1}`, 2.3, at, [16, 20.5])),
    cylinder('turret', 12, [-5.25, 0], [22.7, 27], BLUE),
    cylinder('shaft', 4.8, [-5.25, 0], [27, 30.3], LIGHT),
  ],
  openings: [
    boxOpening('body', 'Passage du corps', 'Body cut-out', wider([-11.35, 11.35]), wider([-6.1, 6.1]), [7, 17]),
    ...screwOpenings(2.3, servoHoles, [5, 19.5]),
  ],
});

// ------------------------------------------------------------------ LCD 16x2 with I2C backpack
// Sources: Xiamen Amotec ADM1602K outline drawing (PCB 80 x 36 x 1.6, holes
// diameter 2.5 at 75 x 31, frame 71.3 x 26.3, 8.6 from the back of the PCB to the
// front); same 80 x 36 outline and 75 x 31 holes on other 1602 datasheets.
// Backpack: DFRobot DFR0175 (40 x 20 x 10).
// not confirmed: where the backpack sits (under the pin row); backpack boards
// vary between sellers. Some 1602 frames are 24.3 high instead of 26.3.
const lcdHoles: Array<[number, number]> = [[-37.5, -15.5], [37.5, -15.5], [-37.5, 15.5], [37.5, 15.5]];

const lcd = centred({
  ref: 'lcd-1602-i2c',
  nameFr: 'Écran LCD 16×2 I2C',
  nameEn: 'LCD 16×2 I2C',
  part: 'lcd-1602-i2c',
  parts: [
    box('pcb', [-40, 40], [-18, 18], [0, 1.6], PCB),
    ...lcdHoles.map((at, i) => drill(`hole-${i + 1}`, 2.5, at, [-1, 2.6])),
    box('frame', [-35.65, 35.65], [-13.15, 13.15], [1.6, 8.6], BLACK),
    box('backpack', [-32.95, 7.05], [-3, 17], [-10, 0], GREY),
  ],
  openings: [
    boxOpening('window', 'Fenêtre de l\'écran', 'Display window', wider([-35.65, 35.65]), wider([-13.15, 13.15]), [1.6, 18.6]),
    // Towards the front, like the window.
    ...screwOpenings(2.5, lcdHoles, [0, 18.6]),
  ],
});

// ------------------------------------------------------------------ HC-SR04
// Sources: Handson Technology HC-SR04 user guide (45 x 20 x 15); iFuture and
// Studiopieters listings (transducers diameter 16, 26 between centres).
// not confirmed: PCB thickness 1.6, header position and pin length 6. The four
// corner holes are left out: no source agrees on them.
const sonars: Array<[number, number]> = [[-13, 0], [13, 0]];

const hcSr04 = centred({
  ref: 'hc-sr04',
  nameFr: 'Capteur à ultrasons HC-SR04',
  nameEn: 'HC-SR04 ultrasonic sensor',
  part: 'hc-sr04',
  parts: [
    box('pcb', [-22.5, 22.5], [-10, 10], [0, 1.6], PCB),
    ...sonars.map((at, i) => cylinder(`sonar-${i + 1}`, 16, at, [1.6, 15], LIGHT)),
    box('header', [-5.08, 5.08], [-12.54, -10], [1.6, 4.14], BLACK),
    // Four pins, 2.54 apart.
    ...[-3.81, -1.27, 1.27, 3.81].map((x, i) => box(`pin-${i + 1}`, [x - 0.32, x + 0.32], [-18.54, -12.54], [2.55, 3.19], GOLD)),
  ],
  openings: sonars.map((at, i) => roundOpening(`sonar-${i + 1}`, `Capsule ${i + 1}`, `Transducer ${i + 1}`, 16 + CLEARANCE, at, [1.6, 25])),
});

// ------------------------------------------------------------------ Buzzer, 12 mm
// Source: Addicore passive buzzer listing (diameter 12, height 8.5, pins 6.5 apart).
// Active buzzers such as TMB12A05 are 9.5 high.
// not confirmed: pin diameter 0.6 and length 4.
const buzzer = centred({
  ref: 'buzzer-12mm',
  nameFr: 'Buzzer 12 mm',
  nameEn: '12 mm buzzer',
  part: 'buzzer',
  parts: [
    cylinder('body', 12, [0, 0], [0, 8.5], BLACK),
    ...[-3.25, 3.25].map((x, i) => cylinder(`pin-${i + 1}`, 0.6, [x, 0], [-4, 0], LIGHT)),
  ],
  openings: [],
});

// ------------------------------------------------------------------ Potentiometer, 16 mm
// Source: KLS WH148-1A-1 drawing (body diameter 17, 9.2 deep, bushing M7 x 0.75
// of 6.2, shaft diameter 6, 15 long from the body with the L15 shaft, panel hole
// diameter 7.2).
// not confirmed: the block standing for the three lugs (reach 13, 12 wide).
const potentiometer = centred({
  ref: 'potentiometer',
  nameFr: 'Potentiomètre 16 mm',
  nameEn: '16 mm potentiometer',
  part: 'potentiometer',
  parts: [
    cylinder('body', 17, [0, 0], [0, 9.2], GREY),
    cylinder('bushing', 7, [0, 0], [9.2, 15.4], LIGHT),
    cylinder('shaft', 6, [0, 0], [15.4, 24.2], LIGHT),
    box('lugs', [-13, -8], [-6, 6], [0.5, 1.5], GOLD),
  ],
  openings: [roundOpening('bushing', 'Trou du canon', 'Bushing hole', 7.2, [0, 0], [9.2, 19.2])],
});

// ------------------------------------------------------------------ LED, 5 mm
// Source: Kingbright L-53 package drawing (dome diameter 5, 8.6 high, flange
// diameter 5.9 x 1, leads 0.5 square, 2.54 apart, 27 long at least, the anode
// 1.5 longer). An RGB LED has the same head with four leads.
const led = centred({
  ref: 'led-5mm',
  nameFr: 'LED 5 mm',
  nameEn: '5 mm LED',
  part: 'led',
  parts: [
    cylinder('flange', 5.9, [0, 0], [0, 1], RED),
    cylinder('body', 5, [0, 0], [1, 6.1], RED),
    { id: 'dome', kind: 'sphere', size: [5, 5, 5], pos: [0, 0, 6.1], rot: [0, 0, 0], color: RED },
    box('anode', [-1.52, -1.02], [-0.25, 0.25], [-28.5, 0], LIGHT),
    box('cathode', [1.02, 1.52], [-0.25, 0.25], [-27, 0], LIGHT),
  ],
  openings: [roundOpening('lens', 'Trou de la LED', 'LED hole', 5.2, [0, 0], [1, 11])],
});

// ------------------------------------------------------------------ Tactile switch, 6 x 6 mm
// Source: Omron B3F-1000 (6 x 6, 4.3 high, plunger diameter 3.5), from the
// datasheet excerpts and distributor listings.
// not confirmed: body height 3.5, legs (6.5 x 4.5 apart, 0.7 x 0.3, 3.5 long).
const legs: Array<[number, number]> = [[-3.25, -2.25], [3.25, -2.25], [-3.25, 2.25], [3.25, 2.25]];

const pushbutton = centred({
  ref: 'pushbutton-6mm',
  nameFr: 'Bouton poussoir 6 mm',
  nameEn: '6 mm push button',
  part: 'pushbutton',
  parts: [
    box('body', [-3, 3], [-3, 3], [0, 3.5], BLACK),
    cylinder('plunger', 3.5, [0, 0], [3.5, 4.3], GREY),
    ...legs.map(([x, y], i) => box(`leg-${i + 1}`, [x - 0.15, x + 0.15], [y - 0.35, y + 0.35], [-3.5, 0.5], LIGHT)),
  ],
  openings: [roundOpening('plunger', 'Trou du bouton', 'Plunger hole', 3.5 + CLEARANCE, [0, 0], [3.5, 13.5])],
});

// ------------------------------------------------------------------ 9 V battery (PP3, 6LR61)
// Source: Panasonic 6LR61AD datasheet, IEC maximums (48.5 over the terminals,
// 46.4 without them, 26.5 x 17.5, terminals 12.7 apart).
// not confirmed: terminal diameters (8 for the socket, 5.75 for the stud).
/** A terminal stands out of the +X end of the case. */
const terminal = (id: string, diameter: number, y: number): DesignItem => ({
  id,
  kind: 'cylinder',
  size: [diameter, diameter, 2.1],
  pos: [47.45, y, 8.75],
  rot: [0, 90, 0],
  color: LIGHT,
});

const battery = centred({
  ref: 'battery-9v',
  nameFr: 'Pile 9 V',
  nameEn: '9 V battery',
  parts: [
    box('case', [0, 46.4], [-13.25, 13.25], [0, 17.5], BLACK),
    terminal('minus', 8, -6.35),
    terminal('plus', 5.75, 6.35),
  ],
  openings: [],
});

export const TEMPLATES: DesignTemplate[] = [
  arduinoUno,
  breadboard,
  servo,
  lcd,
  hcSr04,
  buzzer,
  potentiometer,
  led,
  pushbutton,
  battery,
];

export function templateOf(ref: string | undefined): DesignTemplate | undefined {
  return TEMPLATES.find(template => template.ref === ref);
}

export const TEMPLATE_REFS: ReadonlySet<string> = new Set(TEMPLATES.map(template => template.ref));
