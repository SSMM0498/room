<template>
  <!-- A breadboard wired to an Arduino Uno, seen from above, in thin lines: the colour of
       the text and the primary one. Decorative. -->
  <svg
    :viewBox="`0 0 ${scene.size[0]} ${scene.size[1]}`" preserveAspectRatio="xMaxYMid slice" aria-hidden="true"
    class="art select-none" :class="scene.twoColours ? 'text-default' : 'on-primary text-white'" fill="none" stroke="currentColor" :stroke-width="scene.twoColours ? 2.2 : 1.4" stroke-linecap="round" stroke-linejoin="round"
  >
    <!-- Breadboard: 10 units between two holes, like the pins of the Uno. -->
    <g :transform="transform(scene.board, BOARD)" :class="{ 'blue fine': scene.twoColours }">
      <rect class="paper" :width="BOARD[0]" :height="BOARD[1]" rx="3" />
      <path d="M0 40H330M0 105H330M0 115H330M0 180H330" />
      <path class="blue" d="M22 7H318M22 33H318M22 187H318M22 213H318M8 11v8M8 25v8M8 191v8M8 205v8" />
      <path :d="holes" :stroke-width="scene.twoColours ? 1.8 : 1.1" />
      <!-- On the breadboard, legs in the holes: resistors, LEDs, a button -->
      <template v-if="!scene.twoColours">
        <g v-for="[x, y] in [[90, 65], [150, 145]]" :key="`r${x}`" :transform="`translate(${x} ${y})`">
          <path d="M0 0H50" /><rect class="paper" x="10" y="-5" width="30" height="10" rx="4" /><path class="blue" d="M17 -5v10M23 -5v10M32 -5v10" />
        </g>
        <g v-for="[x, y] in [[60, 75], [120, 85]]" :key="`l${x}`" class="blue">
          <circle class="paper" :cx="x + 5" :cy="y" r="11.5" /><circle :cx="x + 5" :cy="y" r="6.5" />
        </g>
        <path d="M200 93v-8M220 93v-8M200 127v8M220 127v8" /><rect class="paper" x="193" y="93" width="34" height="34" rx="3" /><circle class="blue" cx="210" cy="110" r="10" />
      </template>
    </g>

    <g :transform="transform(scene.uno, UNO)" :class="{ 'plain fine': scene.twoColours }">
      <path class="paper" d="M6 0H255L261 6V12L270 21V150L261 159V204L255 210H6Q0 210 0 204V6Q0 0 6 0Z" />
      <!-- USB port, power socket, reset button -->
      <path class="paper" d="M-25 37H38V84H-25ZM-7 158H48V196H-7ZM-7 164H-14V190H-7" />
      <path d="M12 8H34V28H12ZM8 12h4M8 24h4M34 12h4M34 24h4" />
      <circle cx="23" cy="18" r="5.5" />
      <!-- Mounting holes -->
      <circle v-for="[x, y] in [[54, 10], [258, 32], [258, 138], [60, 200]]" :key="`${x}-${y}`" :cx="x" :cy="y" r="5.5" />
      <!-- Headers -->
      <path d="M69 5H169V15H69ZM175 5H255V15H175ZM105 195H185V205H105ZM195 195H255V205H195Z" />
      <path :d="pins" :stroke-width="scene.twoColours ? 1.8 : 1.1" />
      <path class="blue" d="M100 25H250M112 186H250" />
      <!-- Microcontroller and its legs -->
      <path :d="legs" />
      <path class="paper" d="M106 142H246V170H106V161A5 5 0 0 0 106 151Z" />
      <!-- Capacitors, USB chip, crystal, regulator -->
      <circle cx="74" cy="146" r="11.5" /><circle cx="74" cy="173" r="11.5" />
      <path d="M66 138V154M66 165V181M20 104H42V126H20ZM42 108h6M42 115h6M42 122h6M20 110h-6V120h6" />
      <rect x="62" y="56" width="22" height="22" rx="1" /><path :d="chipLegs" />
      <rect x="58" y="92" width="34" height="13" rx="6.5" /><rect x="61" y="95" width="28" height="7" rx="3.5" />
      <!-- Programming connectors -->
      <path d="M236 76H256V106H236ZM60 24H90V44H60Z" />
      <g class="blue">
        <circle v-for="n in 6" :key="n" :cx="241 + ((n - 1) % 2) * 10" :cy="81 + Math.floor((n - 1) / 2) * 10" r="2.6" />
        <circle v-for="n in 6" :key="`b${n}`" :cx="65 + ((n - 1) % 3) * 10" :cy="29 + Math.floor((n - 1) / 3) * 10" r="2.6" />
      </g>
      <!-- Small components -->
      <path d="M104 42h10v6h-10ZM104 54h10v6h-10ZM104 66h10v6h-10ZM124 42h7v12h-7ZM136 42h7v12h-7ZM104 84h12v8h-12ZM124 86h6v10h-6ZM136 86h6v10h-6ZM214 46h12v7h-12ZM214 60h12v7h-12ZM164 116h14v10h-14ZM167 119h8v4h-8ZM190 118h6v8h-6ZM104 116h10v6h-10ZM122 116h10v6h-10Z" />
    </g>

    <template v-if="scene.sensor && scene.servo">
      <!-- Distance sensor -->
      <g :transform="transform(scene.sensor, SENSOR)">
        <rect class="paper" :width="SENSOR[0]" :height="SENSOR[1]" rx="3" />
        <circle cx="38" cy="38" r="31" /><circle cx="142" cy="38" r="31" />
        <g class="blue"><circle cx="38" cy="38" r="23" /><circle cx="142" cy="38" r="23" /></g>
        <path d="M25 26 51 50M25 38 40 52M36 25 52 39M129 26 155 50M129 38 144 52M140 25 156 39" stroke-width="1" />
        <rect x="76" y="14" width="28" height="12" rx="6" /><path :d="sensorPins" stroke-width="1.1" />
        <circle cx="7" cy="7" r="3" /><circle cx="173" cy="73" r="3" />
      </g>
      <!-- Servomotor -->
      <g :transform="transform(scene.servo, SERVO)">
        <rect class="paper" y="6" :width="SERVO[0]" height="38" rx="3" /><rect class="paper" x="20" width="90" :height="SERVO[1]" rx="3" />
        <circle cx="10" cy="25" r="4" /><circle cx="120" cy="25" r="4" />
        <path class="paper blue" d="M36 14 41 -26A7 7 0 0 1 55 -26L60 14A16 16 0 1 1 36 14Z" />
        <circle class="blue" cx="48" cy="25" r="6" /><circle class="blue" cx="48" cy="-22" r="2" /><circle class="blue" cx="48" cy="-10" r="2" />
      </g>
    </template>

    <g v-for="(cable, i) in cables" :key="i" :class="{ blue: cable.blue }">
      <path :d="cable.d" :stroke-width="scene.twoColours ? 11 : 6" />
      <path :d="cable.d" class="core" :stroke-width="scene.twoColours ? 6.8 : 3.4" />
      <circle v-for="[x, y] in cable.ends" :key="`${x}-${y}`" class="tip" :cx="x" :cy="y" :r="scene.twoColours ? 5 : 3" />
    </g>
  </svg>
</template>

<script setup lang="ts">
type Point = [number, number];
/** Where the middle of a board is, its rotation in degrees, its scale. */
type Place = [x: number, y: number, angle: number, scale: number];
/** A cable from one thing to another, and how far it bends to its side. */
type Thing = 'board' | 'uno' | 'sensor' | 'servo';
interface Cable { from: [Thing, ...Point]; to: [Thing, ...Point]; bend: number; blue?: boolean }
interface Scene {
  size: Point; board: Place; uno: Place; sensor?: Place; servo?: Place; cables: Cable[];
  /** Very large, the breadboard all in the primary colour and the Uno all in that of the text. */
  twoColours?: boolean;
}

const props = defineProps<{ scene: 'hero' | 'corner' }>();

const BOARD: Point = [330, 220];
const UNO: Point = [270, 210];
const SENSOR: Point = [180, 80];
const SERVO: Point = [130, 50];
const SIZES = { board: BOARD, uno: UNO, sensor: SENSOR, servo: SERVO };

const SCENES: Record<'hero' | 'corner', Scene> = {
  // Behind the top of the home: cut by the top and the right side of the page.
  hero: {
    twoColours: true,
    size: [600, 780],
    board: [568, 246, 31, 2.1],
    uno: [656, 497, -54.6, 1.7],
    cables: [
      { from: ['board', 40, 165], to: ['uno', 74, 10], bend: 70, blue: true },
      { from: ['board', 80, 195], to: ['uno', 104, 10], bend: 46 },
      { from: ['board', 90, 135], to: ['uno', 134, 10], bend: 60, blue: true },
      { from: ['board', 120, 145], to: ['uno', 164, 10], bend: 40 },
    ],
  },
  // On a primary background, against the right side: the left one stays empty for a text.
  corner: {
    size: [760, 400],
    board: [650, 12, -45, 1.15],
    uno: [370, 246, 45, 1.1],
    sensor: [655, 322, -14, 0.85],
    servo: [345, 48, -24, 0.85],
    cables: [
      { from: ['board', 20, 125], to: ['uno', 134, 10], bend: 24, blue: true },
      { from: ['board', 30, 155], to: ['uno', 164, 10], bend: 20, blue: true },
      { from: ['board', 50, 195], to: ['uno', 200, 10], bend: 40, blue: true },
      { from: ['servo', 110, 20], to: ['board', 20, 65], bend: -26 },
      { from: ['servo', 110, 30], to: ['board', 30, 85], bend: -14, blue: true },
      { from: ['sensor', 75, 70], to: ['uno', 240, 10], bend: 34, blue: true },
      { from: ['sensor', 105, 70], to: ['board', 120, 205], bend: -70 },
    ],
  },
};
const scene = computed(() => SCENES[props.scene]);

function transform([x, y, angle, scale]: Place, [width, height]: Point) {
  return `translate(${x} ${y}) rotate(${angle}) scale(${scale}) translate(${-width / 2} ${-height / 2})`;
}
/** The same move for one point: a cable ends exactly in its hole. */
function toScene([px, py]: Point, [x, y, angle, scale]: Place, [width, height]: Point): Point {
  const a = angle * Math.PI / 180;
  const dx = (px - width / 2) * scale;
  const dy = (py - height / 2) * scale;
  return [x + dx * Math.cos(a) - dy * Math.sin(a), y + dx * Math.sin(a) + dy * Math.cos(a)].map(n => Math.round(n * 10) / 10) as Point;
}

const range = (count: number, from: number, step = 10) => Array.from({ length: count }, (_, i) => from + i * step);
const squares = (points: Point[], side: number) => points.map(([x, y]) => `M${x - side / 2} ${y - side / 2}h${side}v${side}h${-side}Z`).join('');

const holes = squares([
  ...range(30, 20).flatMap(x => [...range(5, 55), ...range(5, 125)].map((y): Point => [x, y])),
  // The power rails go by groups of five.
  ...range(30, 20).filter((_, i) => i % 6 !== 5).flatMap(x => [15, 25, 195, 205].map((y): Point => [x, y])),
], 4.2);
const pins = squares([
  ...[...range(10, 74), ...range(8, 180)].map((x): Point => [x, 10]),
  ...[...range(8, 110), ...range(6, 200)].map((x): Point => [x, 200]),
], 4.2);
const sensorPins = squares(range(4, 75).map((x): Point => [x, 70]), 4.2);
const legs = range(14, 111).map(x => `M${x - 2} 142v-5h4v5M${x - 2} 170v5h4v-5`).join('');
const chipLegs = range(5, 65, 4).map(x => `M${x} 56v-3M${x} 78v3M62 ${x - 6}h-3M84 ${x - 6}h3`).join('');

const cables = computed(() => scene.value.cables.map(({ from: [start, ...a], to: [end, ...b], bend, blue }) => {
  const from = toScene(a, scene.value[start]!, SIZES[start]);
  const to = toScene(b, scene.value[end]!, SIZES[end]);
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
  const length = Math.hypot(dx, dy) || 1;
  const [nx, ny] = [-dy / length * bend, dx / length * bend];
  const at = (t: number) => `${(from[0] + dx * t + nx).toFixed(1)} ${(from[1] + dy * t + ny).toFixed(1)}`;
  return { blue, ends: [from, to], d: `M${from.join(' ')}C${at(0.2)} ${at(0.8)} ${to.join(' ')}` };
}));
</script>

<style scoped>
.art { --paper: var(--ds-bg); --accent: var(--color-primary); }
.art.on-primary { --paper: var(--color-primary); --accent: #b8d0ff; }
.blue { stroke: var(--accent); }
/* What is above hides what is below, whatever the theme. */
.paper { fill: var(--paper); }
.core { stroke: var(--paper); }
.tip { fill: currentColor; stroke: none; }
.blue .tip { fill: var(--accent); }
/* The lines do not grow with the drawing. */
.fine * { vector-effect: non-scaling-stroke; }
.plain .blue { stroke: currentColor; }
</style>
