<template>
  <!-- One scene per type of content, in thin lines on the primary colour, like the banner of
       the shop on the home (landing/circuit-art.vue). Decorative. -->
  <svg
    viewBox="0 0 320 190" preserveAspectRatio="xMidYMid slice" aria-hidden="true"
    class="art select-none" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"
  >
    <!-- A breadboard with its parts, and the edge of a board it is wired to -->
    <template v-if="type === 'circuit'">
      <g transform="translate(92 -14) rotate(16)">
        <rect class="paper" width="270" height="150" rx="5" />
        <path d="M0 26H270M0 70H270M0 80H270M0 124H270" />
        <path class="blue" d="M12 6H258M12 20H258M12 130H258M12 144H258" />
        <path :d="breadboard" stroke-width="1.1" />
        <!-- A resistor, two LEDs, a button -->
        <path d="M60 46h70" /><rect class="paper" x="74" y="39" width="42" height="14" rx="6" /><path class="blue" d="M84 39v14M92 39v14M105 39v14" />
        <g class="blue"><circle class="paper" cx="160" cy="46" r="14" /><circle cx="160" cy="46" r="8" /><circle class="paper" cx="200" cy="56" r="14" /><circle cx="200" cy="56" r="8" /></g>
        <path d="M94 88v-5M114 88v-5M94 118v5M114 118v5" /><rect class="paper" x="87" y="86" width="34" height="34" rx="4" /><circle class="blue" cx="104" cy="103" r="10" />
      </g>
      <g transform="translate(-34 74) rotate(16)">
        <path class="paper" d="M0 6Q0 0 6 0H112L120 8V140H0Z" />
        <rect x="22" y="8" width="88" height="12" /><path :d="header" stroke-width="1.1" />
        <rect class="blue" x="44" y="50" width="42" height="42" rx="2" /><path class="blue" :d="chipLegs(44, 50, 42)" />
        <circle cx="106" cy="42" r="6" /><circle cx="24" cy="40" r="9" /><circle cx="24" cy="66" r="9" />
      </g>
      <path v-for="(d, i) in ['M20 91C28 34 76 30 125 53', 'M48 99C66 46 104 62 138 82', 'M76 107C98 84 116 96 144 119']" :key="d" class="wire" :class="{ blue: i !== 1 }" :d="d" />
      <path v-for="(d, i) in ['M20 91C28 34 76 30 125 53', 'M48 99C66 46 104 62 138 82', 'M76 107C98 84 116 96 144 119']" :key="`c${d}`" class="core" :class="{ blue: i !== 1 }" :d="d" />
    </template>

    <!-- An enclosure opened above the plate of a printer, with its sizes -->
    <template v-else-if="type === 'model'">
      <path class="blue thin" :d="plate" />
      <path class="paper" :d="iso([[0, 0, 0], [96, 0, 0], [96, 0, 34], [0, 0, 34]])" />
      <path class="paper" :d="iso([[96, 0, 0], [96, 70, 0], [96, 70, 34], [96, 0, 34]])" />
      <path class="paper" :d="iso([[0, 0, 34], [96, 0, 34], [96, 70, 34], [0, 70, 34]])" />
      <path class="paper" :d="iso([[6, 6, 34], [90, 6, 34], [90, 64, 34], [6, 64, 34]])" />
      <path :d="`${iso([[6, 64, 34], [6, 64, 12]], false)}${iso([[6, 6, 34], [6, 6, 26]], false)}${iso([[90, 64, 34], [90, 64, 26]], false)}`" />
      <path class="blue" :d="[[14, 0, 9], [40, 0, 9]].map(([x, , z]) => iso([[x!, 0, z!], [x! + 18, 0, z!], [x! + 18, 0, z! + 13], [x!, 0, z! + 13]])).join('')" />
      <path class="blue" :d="[16, 28, 40, 52].map(y => iso([[96, y, 9], [96, y, 25]], false)).join('')" />
      <path class="blue dash" :d="[[0, 0], [96, 0], [96, 70]].map(([x, y]) => iso([[x!, y!, 38], [x!, y!, 66]], false)).join('')" />
      <path class="paper" :d="iso([[0, 0, 70], [96, 0, 70], [96, 0, 76], [0, 0, 76]])" />
      <path class="paper" :d="iso([[96, 0, 70], [96, 70, 70], [96, 70, 76], [96, 0, 76]])" />
      <path class="paper" :d="iso([[0, 0, 76], [96, 0, 76], [96, 70, 76], [0, 70, 76]])" />
      <path class="blue" :d="iso([[24, 18, 76], [72, 18, 76], [72, 50, 76], [24, 50, 76]])" />
      <path v-for="[x, y] in [[9, 8], [87, 8], [87, 62], [9, 62]]" :key="`${x}-${y}`" :d="`M${at(x!, y!, 76)}m-3 0a3 1.8 0 1 0 6 0a3 1.8 0 1 0 -6 0`" />
      <path class="blue" :d="`${iso([[0, -16, 0], [96, -16, 0]], false)}${iso([[0, -20, 0], [0, -12, 0]], false)}${iso([[96, -20, 0], [96, -12, 0]], false)}${iso([[112, 0, 0], [112, 70, 0]], false)}${iso([[108, 0, 0], [116, 0, 0]], false)}${iso([[108, 70, 0], [116, 70, 0]], false)}`" />
    </template>

    <!-- The workshop being recorded: its screen, the bar of the player, a microphone -->
    <template v-else-if="type === 'tutorial'">
      <g transform="translate(38 22) rotate(-5)">
        <rect class="paper" width="210" height="146" rx="10" />
        <path d="M0 22H210" /><circle cx="13" cy="11" r="3" /><circle cx="24" cy="11" r="3" /><circle cx="35" cy="11" r="3" />
        <path class="blue" d="M132 22V112" /><path class="blue" d="M144 38h40M144 50h52M152 62h36M152 74h24M144 86h30M144 98h18" />
        <rect x="16" y="50" width="62" height="42" rx="4" /><path :d="grid(24, 58, 7, 4, 7.6, 8.6, 2.4)" stroke-width="1" />
        <circle class="blue" cx="104" cy="48" r="10" /><path class="blue" d="M104 58v16M100 58v10M104 33v-4M91 38l-3-3M117 38l3-3" /><path d="M78 74C90 88 100 88 104 74" />
        <path d="M0 112H210" /><path class="blue" d="M44 129H194" /><path d="M44 129h64" stroke-width="3" />
        <circle class="paper" cx="108" cy="129" r="6" /><path d="M72 124v10M140 124v10M168 124v10" /><path class="solid" d="M17 121v16l13-8Z" />
      </g>
      <g transform="translate(262 84) rotate(8)">
        <rect class="paper" x="-17" y="-52" width="34" height="62" rx="17" /><path class="blue" d="M-17 -34H-4M-17 -24H-4M-17 -14H-4M17 -34H4M17 -24H4M17 -14H4" />
        <path d="M-27 -8A27 27 0 0 0 27 -8M0 19V44M-18 44H18" />
      </g>
      <path class="blue" d="M296 30v20M306 20v40M316 32v16M224 8v10M234 2v22" />
    </template>

    <!-- A way with its stages, up to the flag -->
    <template v-else-if="type === 'path'">
      <path class="blue thin" d="M-6 46C40 26 72 60 118 38S210 4 326 30M-6 178C60 150 110 196 180 172S280 150 326 168" />
      <path class="road" :d="ROUTE" /><path class="road-in" :d="ROUTE" /><path class="blue dash" :d="ROUTE" />
      <g v-for="[x, y, n] in [[42, 143, 1], [140, 118, 2], [86, 63, 3], [196, 70, 4]]" :key="n" :transform="`translate(${x} ${y})`">
        <circle class="paper" r="17" /><circle class="blue" r="12" />
        <path v-if="n! < 3" d="M-5 0l4 4 7-8" stroke-width="2.2" /><path v-else-if="n === 3" class="solid" d="M-3 -6v12l9 -6Z" /><path v-else d="M-5 -1h10v7h-10ZM-3 -1v-3a3 3 0 0 1 6 0v3" />
      </g>
      <g transform="translate(264 58)"><ellipse class="blue" cx="0" cy="44" rx="22" ry="7" /><path d="M0 44V-32" stroke-width="2.4" /><path class="paper" d="M0 -32C14 -40 24 -24 42 -32V-6C24 2 14 -14 0 -6Z" /><path class="blue" d="M10 -25v14M21 -23v14M32 -22v14" /></g>
      <path class="blue" d="M20 20l5 -10 5 10ZM36 24l7 -14 7 14ZM286 142l6 -12 6 12ZM300 146l5 -10 5 10Z" />
    </template>

    <!-- On air: the instructor's screen, the waves, and those who follow, one with a hand up -->
    <template v-else-if="type === 'live'">
      <path class="blue" d="M118 58A54 54 0 0 1 202 58M104 44A74 74 0 0 1 216 44M90 30A94 94 0 0 1 230 30" />
      <rect class="paper" x="104" y="62" width="112" height="76" rx="9" /><path d="M146 138l-6 16h40l-6 -16M130 154h60" />
      <WelcomeFace v-if="face" :face="face" :x="144" :y="82" :size="34" />
      <template v-else><circle cx="160" cy="92" r="15" /><path d="M155 89v4M165 89v4M153 98q7 6 14 0" /><path class="blue" d="M132 130c2 -14 16 -18 28 -18s26 4 28 18" /></template>
      <rect class="solid" x="112" y="69" width="26" height="11" rx="5.5" /><circle class="dot" cx="119" cy="74.5" r="2.4" />
      <g v-for="[x, y, s] in FACES" :key="x" :transform="`translate(${x} ${y}) scale(${s})`" :class="{ blue: x === 26 || x === 292 }">
        <circle class="paper" r="17" /><path d="M-6 -4v5M6 -4v5M-6 7q6 5 12 0M-26 42c0 -15 12 -21 26 -21s26 6 26 21" />
      </g>
      <path class="paper" d="M285 90v-22a4 4 0 0 1 8 0v-6a4 4 0 0 1 8 0v6a4 4 0 0 1 8 0v18q0 14 -12 16" />
      <path class="blue" d="M28 52h34a6 6 0 0 1 6 6v14a6 6 0 0 1 -6 6h-20l-9 8v-8h-5a6 6 0 0 1 -6 -6v-14a6 6 0 0 1 6 -6ZM34 62h22M34 69h14" />
    </template>

    <!-- The cap of a school over its books, one of them open on a chip -->
    <template v-else-if="type === 'course'">
      <g transform="translate(60 118)">
        <rect class="paper" y="26" width="180" height="26" rx="4" /><path d="M14 26v26M24 26v26" /><path class="blue" d="M40 34h70M40 43h46" />
        <g transform="translate(14 0)"><rect class="paper" width="160" height="26" rx="4" /><path d="M136 0v26M146 0v26" /><path class="blue" d="M20 9h62M20 17h40" /></g>
        <path class="blue" d="M180 52h60M-60 52H0" />
      </g>
      <path class="paper" d="M106 76v26c14 16 80 16 94 0v-26" />
      <path class="paper" d="M153 26 246 66 153 106 60 66Z" /><path class="blue" d="M153 38 218 66 153 94 88 66Z" />
      <rect class="blue" x="142" y="58" width="22" height="16" rx="2" /><path class="blue" d="M147 58v-4M153 58v-4M159 58v-4M147 74v4M153 74v4M159 74v4" />
      <path d="M246 66v36" stroke-width="2" /><path class="paper" d="M241 102h10l4 24h-18Z" /><path d="M243 112v14M249 112v14" />
      <path class="blue" d="M34 34l3 8 8 3 -8 3 -3 8 -3 -8 -8 -3 8 -3ZM284 28l2 6 6 2 -6 2 -2 6 -2 -6 -6 -2 6 -2ZM20 92h8M24 88v8" />
    </template>

    <!-- Official stages: stairs of courses, a medal at the top -->
    <template v-else-if="type === 'official-path'">
      <g v-for="(step, i) in STAIRS" :key="i">
        <path class="paper" :d="`M${step.x} ${step.y}h62v${190 - step.y}h-62Z`" /><path class="paper" :d="`M${step.x} ${step.y}l14 -10h62l-14 10ZM${step.x + 62} ${step.y}l14 -10V190h-14Z`" />
        <path class="blue" :d="`M${step.x + 10} ${step.y + 14}h36M${step.x + 10} ${step.y + 24}h24`" />
      </g>
      <g class="blue"><path d="M42 126v-14M42 98v-6" class="dash" /><circle cx="42" cy="104" r="5" /><circle cx="104" cy="76" r="5" /></g>
      <path class="blue dash" d="M47 101C62 72 80 76 99 74M109 72C122 46 142 48 160 44" />
      <g transform="translate(246 52)">
        <path class="paper" d="M-14 18 -24 56 -9 49 0 62 6 24ZM14 18 24 56 9 49 0 62 -6 24Z" />
        <path class="paper" :d="medal" /><circle class="blue" r="19" /><path d="M0 -11 3.4 -3.8 11 -3 5.4 2.4 7 10 0 6 -7 10 -5.4 2.4 -11 -3 -3.4 -3.8Z" />
      </g>
      <path class="blue" d="M20 40h10M25 35v10M300 118h8M304 114v8" />
    </template>

    <!-- An open parcel with its components, and a price tag -->
    <template v-else>
      <g transform="translate(118 26) rotate(-10)"><rect class="paper" width="40" height="70" rx="3" /><path :d="grid(8, 8, 4, 8, 7, 7, 2.6)" stroke-width="1" /></g>
      <g class="blue" transform="translate(180 40)"><path class="paper" d="M-13 26V0A13 13 0 0 1 13 0V26ZM-17 26H17V33H-17Z" /><path d="M-6 33V70M6 33V70M-5 8v10h10" /></g>
      <g transform="translate(214 34) rotate(14)"><rect class="paper" width="34" height="60" rx="3" /><circle cx="17" cy="16" r="10" /><circle class="blue" cx="17" cy="16" r="5" /><path d="M9 36h16M9 44h16" /></g>
      <path class="paper" d="M84 92 164 116V188H164L84 164ZM164 116 252 92V164L164 188Z" />
      <path class="paper" d="M84 92 164 116 142 138 60 112ZM252 92 164 116 188 138 276 112Z" />
      <path class="blue" d="M100 146l22 7M100 154l14 4M200 152v18M206 150v18M214 148v18M218 147v18M226 144v18" />
      <path class="blue" d="M66 60C74 36 96 34 112 44" /><g transform="translate(38 48) rotate(-16)"><path class="paper" d="M0 14 12 0H54V28H12Z" /><circle cx="13" cy="14" r="3.4" /><path class="blue" d="M26 10h18M26 18h12" /></g>
      <path class="blue" d="M288 40l3 8 8 3 -8 3 -3 8 -3 -8 -8 -3 8 -3ZM22 128h10M27 123v10" />
    </template>
  </svg>
</template>

<script setup lang="ts">
import type { Face } from '#shared/types/school';
import type { CreateType } from '~/utils/create';

/** `face`: the avatar of the instructor, for the live. */
defineProps<{ type: CreateType; face?: Face }>();

const square = (x: number, y: number, side: number) => `M${x} ${y}h${side}v${side}h${-side}Z`;
const grid = (x: number, y: number, columns: number, rows: number, dx: number, dy: number, side: number) =>
  Array.from({ length: columns * rows }, (_, i) => square(x + (i % columns) * dx, y + Math.floor(i / columns) * dy, side)).join('');

const breadboard = [grid(14, 32, 25, 4, 10, 9, 3), grid(14, 85, 25, 4, 10, 9, 3), grid(14, 11, 25, 1, 10, 0, 3), grid(14, 135, 25, 1, 10, 0, 3)].join('');
const header = grid(26, 12, 9, 1, 9.4, 0, 4);
const chipLegs = (x: number, y: number, side: number) => Array.from({ length: 5 }, (_, i) => x + 5 + i * 8)
  .map(at => `M${at} ${y}v-4M${at} ${y + side}v4M${x} ${y + at - x}h-4M${x + side} ${y + at - x}h4`).join('');

/** Seen from a corner, above: x comes to the right, y goes away to the right, z goes up. */
const at = (x: number, y: number, z: number) => `${(85 + (x + y) * 0.87).toFixed(1)} ${(125 + (x - y) * 0.5 - z).toFixed(1)}`;
const iso = (points: number[][], closed = true) => `M${points.map(([x, y, z]) => at(x!, y!, z!)).join('L')}${closed ? 'Z' : ''}`;
const plate = Array.from({ length: 11 }, (_, i) => -40 + i * 18).map(n => iso([[n, -40, 0], [n, 140, 0]], false) + iso([[-40, n, 0], [140, n, 0]], false)).join('');

const ROUTE = 'M-10 160C30 128 90 160 140 118S40 96 86 63S170 100 196 70S230 104 264 102';
const FACES: [number, number, number][] = [[26, 148, 0.95], [68, 156, 0.95], [250, 158, 0.95], [292, 128, 1]];
const STAIRS = [{ x: 12, y: 136 }, { x: 74, y: 108 }, { x: 136, y: 80 }].reverse();
const medal = `${Array.from({ length: 32 }, (_, i) => {
  const angle = i * Math.PI / 16;
  const radius = i % 2 ? 26 : 30;
  return `${i ? 'L' : 'M'}${(Math.cos(angle) * radius).toFixed(1)} ${(Math.sin(angle) * radius).toFixed(1)}`;
}).join('')}Z`;
</script>

<style scoped>
.art { --paper: var(--color-primary); --accent: #b8d0ff; color: white; background: var(--paper); }
.blue { stroke: var(--accent); }
/* What is above hides what is below. */
.paper { fill: var(--paper); }
.solid { fill: currentColor; }
.dot { fill: var(--paper); stroke: none; }
.thin { stroke-width: 1; opacity: 0.6; }
.dash { stroke-dasharray: 5 6; }
.wire { stroke-width: 7; }
.core { stroke: var(--paper); stroke-width: 4; }
.road { stroke-width: 24; }
.road-in { stroke: var(--paper); stroke-width: 21; }
</style>
