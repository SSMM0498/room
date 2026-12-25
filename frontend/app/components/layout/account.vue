<template>
  <!-- The account in the header. When its owner signs in, the logo greets them, its
       cursor crosses the header and opens into the tile of their avatar, then its "OO"
       and "_" jump in as the face. Signing out sends them back to the logo. -->
  <DsMenu align="end" :items="items">
    <DsButton variant="ghost" color="neutral" size="sm" class="size-10 p-0" :aria-label="$t('header.account_menu')">
      <span ref="spot" class="grid" :class="{ invisible: stage === 'away', landed: stage === 'landed' }" data-testid="account-avatar" :data-stage="stage">
        <DsAvatar alive :bare="stage === 'tile'" :face="user.face" :alt="user.username" />
      </span>
    </DsButton>
  </DsMenu>
</template>

<script setup lang="ts">
import type { SessionUser } from '#shared/types/school';
import type LayoutLogo from './logo.vue';
import type { DsMenuItem } from '~/utils/ds';
import { flyCursor, flyFace, ringOf, spotOf, strokeOf, type LogoPieces } from '~/lib/logo-flight';

type Logo = InstanceType<typeof LayoutLogo>;
const props = defineProps<{ user: SessionUser; items: DsMenuItem[][]; logo: Logo | null }>();
const { t } = useI18n();

const spot = useTemplateRef<HTMLElement>('spot');
const arriving = takeArrival();
/** `away`: not there yet, or gone; `tile`: its colour, without its face. */
const stage = ref<'away' | 'tile' | 'landed' | 'here'>(arriving ? 'away' : 'here');

const still = () => document.hidden || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

/** Where the two "O" and the cursor are, when the name is on screen. */
function piecesOf(logo: Logo): LogoPieces | null {
  const [first, second] = [logo.letter(1), logo.letter(2)];
  return first && second && logo.cursor ? { rings: [ringOf(first), ringOf(second)], stroke: strokeOf(logo.cursor) } : null;
}

async function arrive() {
  // The logo is known once the header is complete, and in place once the page is.
  await sleep(350);
  const { logo, user } = props;
  if (!logo || still()) return;
  const name = user.name.split(' ')[0] || user.username;
  // A long name would push the header around.
  if (!await logo.say(name.length <= 9 ? t('header.hello', { name }) : t('header.hello_short'))) return;
  await sleep(350);
  if (!logo.cursor || !spot.value) return;

  const from = strokeOf(logo.cursor);
  logo.lift('cursor');
  await flyCursor(from, spotOf(spot.value), COURSE_COLOR_STYLES[user.face.color].bg);
  stage.value = 'tile';
  if (!await logo.say('rOOm') || !spot.value) return;

  const pieces = piecesOf(logo);
  if (!pieces) return;
  logo.lift('face');
  await flyFace(pieces, spotOf(spot.value));
  stage.value = 'landed';
  await sleep(500);
  await logo.restore();
}

/** Runs on its own while the session closes: this component is gone before the end. */
async function leave() {
  const { logo } = props;
  if (!logo || !spot.value || still()) return;
  const from = spotOf(spot.value);
  stage.value = 'away';
  await logo.hold();
  const pieces = piecesOf(logo);
  if (pieces) {
    logo.lift('face');
    await flyFace(pieces, from, true);
    logo.lift('');
  }
  if (!await logo.say(t('header.goodbye'))) return;
  await sleep(900);
  await logo.restore();
}
defineExpose({ leave });

onMounted(async () => {
  if (!arriving) return;
  try {
    await arrive();
  } finally {
    if (stage.value !== 'landed') stage.value = 'here';
  }
});
</script>

<style scoped>
.landed { animation: land 0.42s cubic-bezier(0.3, 1.7, 0.5, 1); }
@keyframes land { from { transform: scale(0.75); } }
@media (prefers-reduced-motion: reduce) { .landed { animation: none; } }
</style>
