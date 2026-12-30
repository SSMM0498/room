<template>
  <!-- The drawings of the guide, in thin lines like those of the page "Create" (create/Art.vue):
       white on the primary colour, or the ink of a course colour on its pastel. Their character is
       the avatar of the account. Decorative. -->
  <svg
    :viewBox="`0 0 ${size[0]} ${size[1]}`" :preserveAspectRatio="cover ? 'xMidYMid slice' : 'xMidYMid'" aria-hidden="true"
    class="welcome-art select-none" :class="{ tint }" :style="tint && { '--paper': tint.bg, '--ink': tint.ink }"
  >
    <!-- Welcome: on a breadboard, a lamp in one hand -->
    <template v-if="scene === 'hello'">
      <path class="soft thin" d="M-10 116C90 60 150 150 250 96S430 40 530 110M-10 150C80 100 160 190 262 132S440 84 530 150" />
      <g class="float"><Resistor :x="96" :y="208" :turn="-24" :s="1.4" /></g>
      <g class="float late"><Chip :x="384" :y="176" :w="84" :h="44" :n="6" /><Led :x="80" :y="316" :s="1.3" /></g>
      <g class="float"><g transform="translate(432 326) rotate(28)"><path class="paper" d="M-9 -40h18v34h-18Z" /><path class="soft" d="M-3 -34v22M3 -34v22" /><path d="M-3 -6h6V34l-3 8-3 -8Z" /></g></g>
      <Spark :x="180" :y="130" :s="1.3" /><Spark :x="356" :y="116" /><Spark :x="70" :y="124" /><Spark :x="458" :y="262" :s="1.2" />
      <path class="paper" d="M96 408H424L486 540H34Z" /><path class="soft" d="M84 432H436M66 472H454M58 490H462" /><path class="soft" stroke-width="3" :d="FLOOR" />
      <path class="limb" d="M222 366V428H208M298 366V428H312M184 312C158 322 146 304 148 284" /><Led :x="148" :y="246" :s="1.35" on />
      <path class="limb wave" d="M336 300C362 292 376 270 378 238l-9-14M378 238l1-18M378 238l11-13" />
      <WelcomeFace :face="face" :x="180" :y="212" :size="160" />
      <Wire d="M34 520C-20 470 40 400 96 440" />
    </template>

    <!-- The three doors -->
    <template v-else-if="scene === 'learn'">
      <rect class="paper" x="138" y="30" width="156" height="112" rx="10" /><path d="M138 48H294" /><circle v-for="x in [149, 158, 167]" :key="x" :cx="x" cy="39" r="2.5" />
      <path d="M206 142l-6 18h32l-6-18M188 160h56" />
      <rect class="paper" x="152" y="84" width="68" height="28" rx="3" /><Holes :x="158" :y="91" :cols="7" :rows="2" /><Led :x="240" :y="80" :s="0.8" on /><path class="soft" d="M220 98C228 110 234 114 236 104" />
      <path class="soft" d="M168 126H282" /><path d="M168 126h40" stroke-width="3" /><circle class="paper" cx="208" cy="126" r="4.5" /><path class="solid" d="M149 120v12l10-6Z" />
      <rect class="paper" x="26" y="166" width="92" height="16" rx="3" /><rect class="paper" x="34" y="150" width="78" height="16" rx="3" /><rect class="paper" x="28" y="134" width="84" height="16" rx="3" />
      <path class="soft" d="M38 166v16M50 174h40M100 150v16M46 158h34M40 134v16M52 142h34" />
      <path class="limb" d="M56 124V152H46M80 124V152H92M96 98C112 104 118 96 124 86M40 100C30 106 28 114 30 124" />
      <WelcomeFace :face="face" :x="38" :y="66" :size="60" /><Spark :x="112" :y="40" /><Spark :x="24" :y="46" :s="0.8" />
    </template>

    <template v-else-if="scene === 'build'">
      <g transform="rotate(-5 220 140)">
        <rect class="paper" x="136" y="106" width="172" height="78" rx="6" /><path class="soft" d="M136 122H308M136 168H308" />
        <Holes :x="148" :y="114" :cols="17" :rows="1" /><Holes :x="148" :y="131" :cols="17" :rows="4" /><Holes :x="148" :y="176" :cols="17" :rows="1" />
        <Led :x="254" :y="100" on /><Resistor :x="200" :y="140" :s="0.8" />
      </g>
      <Wire d="M112 92C146 40 176 54 184 124" />
      <path class="limb" d="M56 136V172H46M82 136V172H94M98 108C108 108 112 102 112 92M40 108C28 104 24 94 26 82" />
      <g transform="translate(26 80) rotate(-14)"><path class="paper" d="M-6 -8h12v-22h-12Z" /><path class="soft" d="M0 -26v14" /><path d="M-2 -30h4v-20h-4Z" /></g>
      <WelcomeFace :face="face" :x="38" :y="76" :size="62" /><path class="soft" d="M20 178H122" /><Spark :x="292" :y="42" /><Spark :x="136" :y="26" :s="0.8" />
    </template>

    <template v-else-if="scene === 'teach'">
      <rect class="paper" x="122" y="22" width="150" height="92" rx="7" /><path d="M150 114l-12 34M244 114l12 34" />
      <path class="soft" d="M146 88V48H188M208 48H248V88H204M194 88H146" /><path d="M188 48l4-7 5 14 5-14 6 7M194 80V96M204 74V102" />
      <path class="limb" d="M58 128V168H48M84 128V168H96M100 96C114 92 120 84 128 72M42 98C32 104 32 116 42 120" />
      <WelcomeFace :face="face" :x="40" :y="66" :size="62" /><path class="soft" d="M18 58A44 44 0 0 1 48 26M30 62A28 28 0 0 1 52 42" />
      <WelcomeFace v-for="(other, i) in CLASS" :key="i" :face="other" :x="142 + i * 52" :y="152 + (i % 2) * 6" :size="42" />
      <path class="limb" d="M182 160C190 150 188 144 188 136" /><Spark :x="296" :y="40" />
    </template>

    <!-- The subjects -->
    <template v-else-if="scene === 'arduino'">
      <g transform="rotate(-6 130 92)">
        <path class="paper" d="M58 40H198L206 48V132L198 142H58Q52 142 52 136V46Q52 40 58 40Z" /><rect class="paper" x="36" y="56" width="38" height="28" rx="2" /><rect class="paper" x="42" y="108" width="32" height="22" rx="2" />
        <path d="M92 46H194V54H92ZM112 128H194V136H112Z" /><Holes :x="97" :y="50" :cols="11" :rows="1" /><Holes :x="117" :y="132" :cols="9" :rows="1" />
        <rect class="paper" x="112" y="92" width="80" height="18" rx="3" /><path class="soft" :d="[120, 130, 140, 150, 160, 170, 180].map(x => `M${x} 92v-4M${x} 110v4`).join('')" />
        <circle class="soft" cx="92" cy="104" r="8" /><rect class="soft" x="86" y="66" width="16" height="14" rx="2" />
      </g>
      <Led :x="256" :y="72" :s="1.35" on /><path d="M181 41C226 14 206 128 249 113M189 124C206 168 262 160 263 113" stroke-width="2.6" />
    </template>

    <template v-else-if="scene === 'electricity'">
      <path d="M86 58V34H236V62M86 116V142H236V122" stroke-width="2.6" />
      <rect class="paper" x="64" y="62" width="44" height="54" rx="6" /><path class="paper" d="M76 54h20v8h-20Z" /><path d="M64 82h44" /><path d="M86 66v10M81 71h10M81 100h10" stroke-width="2.6" />
      <path class="lit" d="M222 108c0-10-14-14-14-32a28 28 0 0 1 56 0c0 18-14 22-14 32Z" /><path class="paper" d="M222 108h28v14h-28Z" /><path d="M222 115h28M229 106V84l7 8 7-8v22" />
      <path class="ray" d="M198 52l-9-7M274 52l9-7M196 80h-11M276 80h11" /><path class="soft" d="M138 27l9 7-9 7M182 135l-9 7 9 7" stroke-width="2.6" /><path class="solid" d="M164 60l-20 30h13l-5 24 22-32h-14Z" />
    </template>

    <template v-else-if="scene === 'components'">
      <path class="soft" d="M20 136H300M20 146H300" /><Holes :x="30" :y="141" :cols="30" :rows="1" />
      <path d="M36 136V84H80V136" /><rect class="paper" x="40" y="76" width="36" height="16" rx="7" /><path class="soft" d="M49 76v16M58 76v16M68 76v16" stroke-width="3" />
      <Led :x="126" :y="92" :s="1.45" on />
      <path d="M184 104V136M200 104V136" /><path class="paper" d="M172 52V104H212V52" /><ellipse class="paper" cx="192" cy="52" rx="20" ry="7" /><path class="soft" d="M202 62V100M196 72h12M196 82h12" />
      <path d="M246 98V136M258 98V136M270 98V136" /><path class="paper" d="M236 98V74A22 22 0 0 1 280 74V98Z" /><path class="soft" d="M246 82h24M250 90h16" />
    </template>

    <template v-else-if="scene === 'code'">
      <rect class="paper" x="56" y="24" width="180" height="124" rx="10" /><path d="M56 44H236" /><circle v-for="x in [68, 78, 88]" :key="x" :cx="x" cy="34" r="2.5" />
      <path d="M74 60h38M122 60h20M90 76h52M106 92h64M106 108h34M90 124h20" stroke-width="5" /><path class="soft" d="M150 60h10M152 76h36M180 92h24M150 108h42" stroke-width="5" /><path class="soft thin" d="M80 70v58" /><path class="glow" d="M120 117v14" stroke-width="3" />
      <g class="float"><path class="paper" d="M212 82h56a8 8 0 0 1 8 8v26a8 8 0 0 1-8 8h-32l-5 6h-10l-5-6h-4a8 8 0 0 1-8-8V90a8 8 0 0 1 8-8Z" /><path d="M226 96l-9 8 9 8M254 96l9 8-9 8M244 93l-8 22" stroke-width="2.6" /></g>
    </template>

    <template v-else-if="scene === 'computer'">
      <path class="soft" d="M0 62H98M0 85H98M0 108H98M222 62H320M222 85H320M222 108H320" />
      <path d="M126 38V24M148 38V24M170 38V24M192 38V24M126 132V146M148 132V146M170 132V146M192 132V146" />
      <rect class="paper" x="98" y="38" width="124" height="94" rx="10" /><rect class="soft" x="112" y="52" width="96" height="66" rx="5" /><path d="M124 104V92h16V78h16V96h18V66h16v38" stroke-width="2.6" />
      <g v-for="[bit, x, y] in BITS" :key="`${x}-${y}`"><rect class="paper" :x="x - 8" :y="y - 10" width="18" height="20" rx="5" /><text :x="x + 1" :y="y + 5">{{ bit }}</text></g>
    </template>

    <template v-else-if="scene === 'unsure'">
      <path class="soft" d="M20 148H300" /><path d="M212 148V28" stroke-width="4" />
      <path class="paper" d="M196 36h64l12 11-12 11h-64ZM228 66h-66l-12 11 12 11h66ZM196 96h52l12 11-12 11h-52Z" /><path class="soft" d="M208 47h40M168 77h46M208 107h32" />
      <path class="limb" d="M74 116V148H64M100 116V148H112M116 92C130 92 132 78 122 68M58 92C48 98 46 108 50 116" />
      <WelcomeFace :face="face" :x="56" :y="56" :size="62" /><path d="M122 34q0-10 10-10t10 9q0 7-10 11v5M132 57v.1" stroke-width="3.2" /><Spark :x="286" :y="32" :s="0.9" />
    </template>

    <!-- The levels: one plant whose flowers are LEDs, in a pot that is the avatar -->
    <g v-else-if="plant" :transform="`translate(160 188) scale(${plant.s}) translate(-160 -174)`">
      <path class="soft" d="M70 172H250" /><path :d="plant.stem" stroke-width="3" /><path class="paper" :d="plant.leaves" /><path v-if="scene === 'never'" class="soft" d="M92 60v8M228 52v8M118 34v8M204 28v8" />
      <g v-for="[x, y, lit] in plant.flowers" :key="x" :transform="`translate(${x} ${y})`">
        <path :class="lit ? 'lit' : 'paper'" d="M-9 9V-2a9 9 0 0 1 18 0V9Z" /><path d="M-12 9h24" /><path v-if="lit" class="ray" d="M0 -16v-5M-13 -10l-4-4M13 -10l4-4" />
      </g>
      <path class="paper" d="M124 112h72v12h-72Z" /><WelcomeFace :face="face" :x="134" :y="122" :size="52" />
    </g>

    <!-- The path advised: a stage per course, up to the flag -->
    <template v-else>
      <path class="soft thin" d="M-10 80C80 40 150 100 240 60S420 30 530 70M440 230C480 210 510 240 530 220" />
      <path :d="ROAD" stroke-width="34" /><path :d="ROAD" class="inside" stroke-width="30" /><path class="soft dash" :d="ROAD" />
      <g v-for="([x, y], i) in STAGES.slice(0, stages)" :key="x">
        <circle :class="i ? 'paper' : 'lit'" :cx="x" :cy="y" r="24" /><text v-if="i" class="large" :x="x" :y="y + 6">{{ i + 1 }}</text><path v-else :d="`M${x - 5} ${y - 8}v16l13-8Z`" fill="#0d0d0f" stroke="none" />
      </g>
      <ellipse class="soft" cx="408" cy="102" rx="26" ry="8" /><path d="M408 100V22" stroke-width="3.5" /><path class="paper" d="M408 24C428 14 440 36 464 24V58C440 70 428 48 408 58Z" /><path class="soft" d="M422 30v22M436 34v22M450 36v20" />
      <path class="limb" d="M50 430V474H38M82 430V474H94M102 396C118 392 122 380 120 366M30 398C18 404 16 416 20 426" /><WelcomeFace :face="face" :x="26" :y="354" :size="80" />
      <Led :x="462" :y="400" :s="1.2" on /><Resistor :x="236" :y="224" :turn="12" /><Chip :x="330" :y="212" :w="60" :h="30" :n="4" />
      <Spark :x="60" :y="160" :s="1.3" /><Spark :x="236" :y="100" /><Spark :x="470" :y="306" />
    </template>
  </svg>
</template>

<script lang="ts">
import type { FunctionalComponent } from 'vue';
import type { CourseColor, Face } from '#shared/types/school';
import type { WelcomeDoor, WelcomeLevel, WelcomeSubject } from '~/utils/welcome';

export type WelcomeScene = 'hello' | WelcomeDoor | WelcomeSubject | WelcomeLevel | 'advice';

/** Those on the primary colour are absent. */
const TINTS: Partial<Record<WelcomeScene, CourseColor>> = {
  arduino: 'sky', electricity: 'yellow', components: 'rose', code: 'violet', computer: 'teal', unsure: 'slate', never: 'lime', some: 'peach', ease: 'violet',
};

// ── Pieces common to several drawings ───────────────────────────────────────
interface Place { x: number; y: number; s?: number }
const place = ({ x, y, s = 1 }: Place, turn = 0) => `translate(${x} ${y}) rotate(${turn}) scale(${s})`;

const Led: FunctionalComponent<Place & { on?: boolean }> = props => h('g', { transform: place(props) }, [
  h('path', { d: 'M-5 14v16M5 14v16' }),
  h('path', { class: props.on ? 'lit' : 'paper', d: 'M-10 10V-2a10 10 0 0 1 20 0V10Z' }),
  h('path', { class: 'paper', d: 'M-13 10h26v5h-26Z' }),
  props.on && h('path', { class: 'ray', d: 'M0 -19v-8M-15 -13l-6-6M15 -13l6-6M-19 1h-8M19 1h8' }),
]);
Led.props = { x: Number, y: Number, s: Number, on: Boolean };

const Resistor: FunctionalComponent<Place & { turn?: number }> = props => h('g', { transform: place(props, props.turn) }, [
  h('path', { d: 'M-34 0H34' }),
  h('rect', { class: 'paper', x: -19, y: -7, width: 38, height: 14, rx: 6 }),
  h('path', { 'class': 'soft', 'd': 'M-9 -7V7M0 -7V7M10 -7V7', 'stroke-width': 3 }),
]);
Resistor.props = { x: Number, y: Number, s: Number, turn: Number };

const Chip: FunctionalComponent<{ x: number; y: number; w: number; h: number; n: number }> = props => h('g', [
  h('path', { d: Array.from({ length: props.n }, (_, i) => props.x + (props.w / (props.n + 1)) * (i + 1)).map(at => `M${at} ${props.y}v-7M${at} ${props.y + props.h}v7`).join('') }),
  h('rect', { class: 'paper', x: props.x, y: props.y, width: props.w, height: props.h, rx: 4 }),
  h('circle', { class: 'soft', cx: props.x + 9, cy: props.y + 9, r: 2.5 }),
]);
Chip.props = { x: Number, y: Number, w: Number, h: Number, n: Number };

const dots = (x: number, y: number, cols: number, gap: number) => Array.from({ length: cols }, (_, i) => `M${(x + i * gap).toFixed(1)} ${y}h.01`).join('');
const Holes: FunctionalComponent<{ x: number; y: number; cols: number; rows: number }> = props =>
  h('path', { 'class': 'soft', 'stroke-width': 2.6, 'd': Array.from({ length: props.rows }, (_, i) => dots(props.x, props.y + i * 9, props.cols, 9)).join('') });
Holes.props = { x: Number, y: Number, cols: Number, rows: Number };

const Spark: FunctionalComponent<Place> = props => h('path', { class: 'soft', transform: place(props), d: 'M0 -9l2.5 6.5L9 0 2.5 2.5 0 9-2.5 2.5-9 0-2.5-2.5Z' });
Spark.props = { x: Number, y: Number, s: Number };

const Wire: FunctionalComponent<{ d: string }> = props => [h('path', { 'd': props.d, 'stroke-width': 7 }), h('path', { 'd': props.d, 'class': 'inside', 'stroke-width': 3.5 })];
Wire.props = { d: String };

// ── What the drawings hold ──────────────────────────────────────────────────
/** The holes of the breadboard seen from the front: each row is wider than the one behind. */
const FLOOR = [442, 452, 462, 502, 514, 526].map((y) => {
  const width = 316 + (y - 408) * 0.94;
  return dots(260 - width / 2 + width / 23, y, 22, width / 23);
}).join('');

const CLASS: Face[] = [{ color: 'mint', eyes: 'open', mouth: 'round' }, { color: 'pink', eyes: 'happy', mouth: 'flat' }, { color: 'peach', eyes: 'odd', mouth: 'smile' }];
const BITS: [bit: number, x: number, y: number][] = [[1, 20, 62], [0, 52, 62], [0, 34, 85], [1, 70, 85], [1, 14, 108], [1, 48, 108], [0, 250, 62], [1, 284, 62], [1, 240, 85], [0, 272, 85], [1, 256, 108], [0, 292, 108]];

const PLANTS: Record<WelcomeLevel, { s: number; stem: string; leaves: string; flowers: [x: number, y: number, lit: boolean][] }> = {
  never: { s: 1.3, stem: 'M160 116V92', leaves: 'M160 100c-4-14-18-16-26-14 2 12 14 18 26 14ZM160 96c2-14 14-18 24-16 0 12-12 20-24 16Z', flowers: [] },
  some: { s: 1.2, stem: 'M160 116V56M160 92C142 90 132 82 130 72', leaves: 'M160 104c10-14 24-14 32-9-6 12-20 16-32 9Z', flowers: [[160, 46, true], [128, 62, false]] },
  ease: {
    s: 1.08, stem: 'M160 116V44M160 96C132 94 112 82 108 62M160 88C186 88 208 76 212 56M160 72C146 66 138 54 136 40M160 66C176 60 184 48 186 34',
    leaves: 'M160 108c10-12 24-12 32-7-6 12-20 14-32 7ZM160 108c-10-12-24-12-32-7 6 12 20 14 32 7Z', flowers: [[160, 32, true], [106, 52, true], [214, 46, true], [134, 30, true], [188, 24, true]],
  },
};

const ROAD = 'M-30 440C40 440 90 404 150 408S230 434 282 420 420 420 394 372 380 296 352 288 270 300 226 284 100 300 116 244 110 164 160 160 240 172 284 158 392 140 408 100';
/** Where the courses are on the road: a longer path shows its first ones. */
const STAGES: [x: number, y: number][] = [[150, 408], [282, 420], [394, 372], [352, 288], [226, 284], [116, 244], [160, 160], [284, 158]];
</script>

<script setup lang="ts">
const { scene, stages = 7 } = defineProps<{
  scene: WelcomeScene;
  face: Face;
  /** How many courses the path has. */
  stages?: number;
  /** Fills its box, cut by its edges, instead of being shown whole. */
  cover?: boolean;
}>();

const tint = computed(() => { const color = TINTS[scene]; return color && COURSE_COLOR_STYLES[color]; });
const plant = computed(() => (scene in PLANTS ? PLANTS[scene as WelcomeLevel] : null));
const size = computed(() => {
  if (scene === 'hello') return [520, 540];
  if (scene === 'advice') return [520, 520];
  return [320, scene in PLANTS || ['learn', 'build', 'teach'].includes(scene) ? 200 : 170];
});
</script>

<style>
/* Not scoped: the pieces are functional components, which scoped styles do not reach. */
.welcome-art {
  --paper: var(--color-primary);
  --ink: #fff;
  --soft: #b8d0ff;
  --lit: #ffd84d;
  background: var(--paper);
  fill: none;
  stroke: var(--ink);
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.welcome-art.tint { --soft: color-mix(in srgb, var(--ink) 45%, var(--paper)); }
/* What is above hides what is below. */
.welcome-art .paper { fill: var(--paper); }
.welcome-art .inside { stroke: var(--paper); }
.welcome-art .soft { stroke: var(--soft); }
.welcome-art .lit { fill: var(--lit); }
.welcome-art .solid { fill: var(--ink); stroke: none; }
.welcome-art .thin { stroke-width: 1.2; }
.welcome-art .dash { stroke-dasharray: 5 7; }
.welcome-art .limb { stroke-width: 4; }
.welcome-art .ray { stroke-width: 2.4; }
.welcome-art text { fill: var(--ink); stroke: none; font: 700 13px ui-monospace, Menlo, monospace; text-anchor: middle; }
.welcome-art text.large { font-size: 17px; }
@media (prefers-reduced-motion: no-preference) {
  .welcome-art .ray, .welcome-art .glow { animation: welcome-glow 2.2s ease-in-out infinite; }
  .welcome-art .float { animation: welcome-float 5s ease-in-out infinite; }
  .welcome-art .late { animation-delay: -2.5s; }
  .welcome-art .wave { transform-box: fill-box; transform-origin: 0% 100%; animation: welcome-wave 1.8s ease-in-out infinite; }
}
@keyframes welcome-glow { 50% { opacity: 0.3; } }
@keyframes welcome-float { 50% { transform: translateY(-7px); } }
@keyframes welcome-wave { 0%, 100% { transform: rotate(-7deg); } 50% { transform: rotate(12deg); } }
</style>
