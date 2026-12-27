<template>
  <!-- "rOOm_", typed letter by letter with the "_" as the cursor: once when the site
       opens, then every two and a half minutes. After the name comes the path of the
       page (rOOm/catalogue_), typed when the page changes. -->
  <span class="relative inline-grid whitespace-pre" :class="{ 'max-md:text-[16px]': view.length > 5 }">
    <!-- Two hidden copies keep the width while the letters come. -->
    <span class="col-start-1 row-start-1 invisible flex items-baseline" aria-hidden="true">
      <span>{{ NAME }}</span>
      <span v-if="trail.length" class="trail"><span v-for="(crumb, i) in trail" :key="i" class="crumb"><i>/</i><b>{{ crumb.label }}</b></span></span>
      <span>_</span>
    </span>
    <span v-if="view.length > NAME.length" class="col-start-1 row-start-1 invisible" aria-hidden="true">{{ view }}_</span>

    <span class="col-start-1 row-start-1 flex items-baseline">
      <component :is="to ? NuxtLink : 'span'" :to="to" :aria-label="NAME" class="block">
        <!-- Never empty, so that the line keeps its height and can be clicked. -->
        <span ref="letters" aria-hidden="true" data-testid="logo-text">&#8203;<span
          v-for="(letter, i) in view" :key="i" class="inline-block" :class="{ invisible: lifted === 'face' && (i === 1 || i === 2) }"
        >{{ letter === ' ' ? '\u00a0' : letter }}</span></span>
      </component>
      <nav v-if="path.length && !busy" class="trail" :aria-label="$t('header.trail')" data-testid="trail">
        <span v-for="(crumb, i) in path" v-show="crumb.shown > 0" :key="i" class="crumb">
          <i aria-hidden="true">/</i>
          <NuxtLink v-if="crumb.to" :to="crumb.to" class="hover:text-default hover:underline" :aria-label="crumb.label">{{ crumb.label.slice(0, crumb.shown - 1) }}</NuxtLink>
          <b v-else :title="crumb.label" :aria-label="crumb.label" aria-current="page">{{ crumb.label.slice(0, crumb.shown - 1) }}</b>
        </span>
      </nav>
      <span ref="cursor" class="text-primary" :class="{ blink: blinking, invisible: lifted }" aria-hidden="true">_</span>
    </span>
  </span>
</template>

<script lang="ts">
import { NuxtLink } from '#components';

/** When the last typing began. Shared by the logos of all the layouts: changing page does not start it again. */
let lastTyped = -Infinity;
</script>

<script setup lang="ts">
/** `to`: where the logo leads. `trail`: where the page is. */
const props = withDefaults(defineProps<{ to?: string; trail?: Crumb[] }>(), { to: undefined, trail: () => [] });

const NAME = 'rOOm';
const EVERY = 150_000;

/** What is shown now: the name, or what the logo says to someone signing in or out. */
const view = ref(NAME);
/** Something else than the name and the path is shown, or being typed. */
const busy = ref(false);
const blinking = ref(false);
/** What left the logo to cross the page (lib/logo-flight.ts). */
const lifted = ref<'' | 'cursor' | 'face'>('');

const letters = useTemplateRef<HTMLElement>('letters');
const cursor = useTemplateRef<HTMLElement>('cursor');

// Nobody is looking, or asked for no movement.
const still = () => document.hidden || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

let timer: ReturnType<typeof setTimeout> | undefined;
/** Each thing the logo does takes a new number: the one before stops where it is. */
let run = 0;
function begin() {
  clearTimeout(timer);
  blinking.value = true;
  return ++run;
}

/** Types what is missing to `word`. False when something else took over. */
async function spell(word: string, mine: number, ms: number) {
  while (view.value.length < word.length) {
    view.value = word.slice(0, view.value.length + 1);
    await sleep(ms);
    if (mine !== run) return false;
  }
  return true;
}

/** The name is there: its path follows, and the next typing is planned. */
async function settle(mine: number) {
  view.value = NAME;
  lifted.value = '';
  busy.value = false;
  planNext();
  await sleep(1800);
  if (mine === run) blinking.value = false;
}

function planNext() {
  clearTimeout(timer);
  timer = setTimeout(typeName, Math.max(0, lastTyped + EVERY - Date.now()));
}

async function typeName() {
  const mine = begin();
  lastTyped = Date.now();
  if (!still()) {
    busy.value = true;
    view.value = '';
    await sleep(700);
    if (mine !== run || !await spell(NAME, mine, 220)) return;
  }
  await settle(mine);
}

/** Says something in place of what is shown, until `restore`. False when something else took over. */
async function say(message: string, ms = 100) {
  const mine = begin();
  busy.value = true;
  while (view.value) {
    view.value = view.value.slice(0, -1);
    await sleep(45);
    if (mine !== run) return false;
  }
  lifted.value = '';
  return await spell(message, mine, ms);
}

/** Types the name again if something else is shown, then its path. */
async function restore() {
  lastTyped = Date.now();
  if (view.value !== NAME || lifted.value) {
    if (!await say(NAME, 140)) return;
  }
  await settle(begin());
}

/** Shows the bare name, without its path, for its pieces to leave or to come back. */
async function hold() {
  begin();
  busy.value = true;
  view.value = NAME;
  await nextTick();
}

/* The path: the letters shown go back to what the two pages share, then on to the new one. */
const steps = shallowRef<Crumb[]>(props.trail);
const flat = (crumbs: Crumb[]) => crumbs.map(crumb => `/${crumb.label}`).join('');
const count = ref(flat(props.trail).length);
const path = computed(() => {
  let start = 0;
  return steps.value.map((crumb) => {
    const shown = Math.max(0, count.value - start);
    start += crumb.label.length + 1;
    return { ...crumb, shown };
  });
});

let trailRun = 0;
async function typeTrail(fromStart = false) {
  const mine = ++trailRun;
  const goal = flat(props.trail);
  const now = flat(steps.value);
  let same = 0;
  while (!fromStart && same < goal.length && goal[same] === now[same]) same++;
  if (still()) {
    steps.value = props.trail;
    count.value = goal.length;
    return;
  }
  const pace = Math.max(1, Math.ceil(goal.length / 25));
  while (!fromStart && count.value > same) {
    count.value = Math.max(same, count.value - pace);
    await sleep(18);
    if (mine !== trailRun) return;
  }
  steps.value = props.trail;
  count.value = Math.min(count.value, same);
  while (count.value < goal.length) {
    count.value = Math.min(goal.length, count.value + pace);
    await sleep(38);
    if (mine !== trailRun) return;
  }
}
watch(() => flat(props.trail), () => { if (!busy.value) void typeTrail(); });
watch(busy, (is) => { if (!is) void typeTrail(true); });

onMounted(planNext);
onBeforeUnmount(() => {
  clearTimeout(timer);
  run++;
  trailRun++;
});

defineExpose({
  say, restore, hold,
  lift: (what: '' | 'cursor' | 'face') => { lifted.value = what; },
  letter: (i: number) => letters.value?.children[i] ?? null,
  cursor,
});
</script>

<style scoped>
.blink { animation: blink 0.9s steps(1) infinite; }
@keyframes blink { 50% { opacity: 0; } }

/* On a small screen there is only room for the name; the pages keep their way back. */
.trail { display: none; font-size: max(0.62em, 14px); font-weight: 600; letter-spacing: 0; color: var(--ds-text-muted); }
@media (min-width: 1024px) { .trail { display: flex; align-items: baseline; } }
.crumb { display: flex; align-items: baseline; }
.crumb i { font-style: normal; margin: 0 0.15em 0 0.2em; color: var(--ds-text-dimmed); }
.crumb b { font-weight: 600; color: var(--ds-text); }
.crumb a, .crumb b { max-width: 14rem; overflow: hidden; text-overflow: ellipsis; }
</style>
