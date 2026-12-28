<template>
  <div class="min-h-screen bg-page text-default font-sans">
    <div class="mx-auto max-w-6xl px-6 py-12 flex flex-col gap-14">
      <header class="flex items-start justify-between gap-6">
        <div>
          <p class="text-sm font-bold uppercase tracking-widest text-primary">rOOm</p>
          <h1 class="text-5xl font-extrabold tracking-tight mt-1">Design system</h1>
          <p class="text-muted mt-3 max-w-2xl">
            Every page is built from the components below. The tokens are in <code>assets/css/main.css</code>,
            the components in <code>components/ds</code>.
          </p>
        </div>
        <LayoutColorSwitch />
      </header>

      <section>
        <h2 class="ds-h2">Logo</h2>
        <p class="text-5xl font-bold"><LayoutLogo /></p>
      </section>

      <section>
        <h2 class="ds-h2">Colours</h2>
        <div class="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-4">
          <div v-for="s in SWATCHES" :key="s" class="flex flex-col gap-2">
            <div class="h-16 rounded-2xl border border-default" :style="{ backgroundColor: `var(--ds-${s})` }"/>
            <p class="text-sm font-semibold">{{ s }}</p>
          </div>
        </div>
      </section>

      <section>
        <h2 class="ds-h2">Course themes</h2>
        <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
          <div v-for="p in THEME_STYLE_LIST" :key="p.key" class="rounded-2xl overflow-hidden shadow-card bg-default">
            <div class="h-24 grid place-items-center" :style="{ backgroundColor: p.bg }">
              <Icon :name="p.icon" class="size-8" :style="{ color: p.ink }" />
            </div>
            <p class="p-3 font-semibold capitalize">{{ p.key }}</p>
          </div>
        </div>
      </section>

      <section>
        <h2 class="ds-h2">Course card colours</h2>
        <CatalogColorPicker v-model="cardColor" fallback="peach" />
      </section>

      <section>
        <h2 class="ds-h2">Typography, radii and shadows</h2>
        <div class="flex flex-col gap-3 rounded-card bg-default shadow-card p-7">
          <p class="text-5xl font-extrabold tracking-tight">Display</p>
          <p class="text-3xl font-extrabold tracking-tight">Heading 1</p>
          <p class="text-xl font-bold">Heading 2</p>
          <p class="text-base">Body: build electronics by doing.</p>
          <p class="text-sm text-muted">Small and muted: 25 min</p>
        </div>
      </section>

      <section>
        <h2 class="ds-h2">Page headings, empty lists and page banner</h2>
        <div class="flex flex-col gap-6 rounded-card bg-default shadow-card p-7">
          <DsHeading title="My contents" subtitle="A page title, with its actions"><DsButton icon="i-ri-add-line">New</DsButton></DsHeading>
          <DsHeading :level="2" title="Section title" />
          <DsEmpty text="Nothing here yet."><DsButton>Browse the catalog</DsButton></DsEmpty>
          <CatalogIdeas about="creations" icon="i-ri-folder-open-line" text="An empty page always offers three ways to go on."><DsButton>Create</DsButton></CatalogIdeas>
          <CatalogBanner class="rounded-card" title="Read a temperature sensor" :themes="samples[1]!.themes">
            <template #label><DsTag class="bg-white text-ink" icon="i-ri-time-line">22 min</DsTag></template>
            <template #author>rOOm courses</template>
            <DsButton size="lg" icon="i-ri-play-line">Watch</DsButton>
          </CatalogBanner>
        </div>
      </section>

      <section>
        <h2 class="ds-h2">What can be created</h2>
        <CreateTypes admin verified />
      </section>

      <section>
        <h2 class="ds-h2">Buttons</h2>
        <div class="flex flex-col gap-4">
          <div v-for="variant in BUTTON_VARIANTS" :key="variant" class="flex flex-wrap items-center gap-3">
            <DsButton v-for="color in COLORS" :key="color" :variant="variant" :color="color" class="capitalize">{{ color }}</DsButton>
          </div>
          <div class="flex flex-wrap items-center gap-3">
            <DsButton v-for="size in SIZES" :key="size" :size="size" icon="i-ri-play-line">Size {{ size }}</DsButton>
          </div>
          <div class="flex flex-wrap items-center gap-3">
            <DsButton icon="i-ri-bookmark-line" variant="outline" color="neutral" aria-label="Save" />
            <DsButton trailing-icon="i-ri-arrow-right-line" color="neutral">With an icon</DsButton>
            <DsButton loading>Loading</DsButton>
            <DsButton disabled>Disabled</DsButton>
          </div>
        </div>
      </section>

      <section>
        <h2 class="ds-h2">Tags and chips</h2>
        <div class="flex flex-col gap-4">
          <div v-for="variant in TAG_VARIANTS" :key="variant" class="flex flex-wrap gap-2">
            <DsTag v-for="color in COLORS" :key="color" :variant="variant" :color="color" class="capitalize">{{ color }}</DsTag>
          </div>
          <div class="flex flex-wrap gap-2">
            <DsChip v-for="name in CHIPS" :key="name" :active="chip === name" @click="chip = name">{{ name }}</DsChip>
          </div>
        </div>
      </section>

      <section>
        <h2 class="ds-h2">Fields</h2>
        <div class="grid md:grid-cols-2 gap-6 rounded-card bg-default shadow-card p-7">
          <DsField label="Title" required hint="Up to 120 characters"><DsInput v-model="form.title" placeholder="Blink an LED" class="w-full" /></DsField>
          <DsField label="Search"><DsInput v-model="form.search" icon="i-ri-search-line" pill placeholder="Search a course" class="w-full" /></DsField>
          <DsField label="Level"><DsSelect v-model="form.level" :items="LEVEL_ITEMS" class="w-full" /></DsField>
          <DsField label="E-mail" error="This address is not valid."><DsInput v-model="form.email" class="w-full" /></DsField>
          <DsField label="Password"><DsInput v-model="form.password" type="password" autocomplete="off" class="w-full" /></DsField>
          <DsField label="Description"><DsTextarea v-model="form.description" /></DsField>
          <DsField label="Resistance (ohms)"><DsNumberInput v-model="form.ohms" :min="0" :max="1000" :step="10" /></DsField>
          <DsField label="Visibility"><DsRadioGroup v-model="form.visibility" :items="VISIBILITY_ITEMS" /></DsField>
          <div class="flex flex-col gap-4">
            <DsCheckbox v-model="form.checked" label="I accept the terms" />
            <DsSwitch v-model="form.featured" label="Featured" />
          </div>
        </div>
      </section>

      <section>
        <h2 class="ds-h2">Messages</h2>
        <div class="flex flex-col gap-3">
          <DsAlert color="success" icon="i-ri-check-line" title="Course published" description="Learners can now find it in the catalog." />
          <DsAlert color="warning" icon="i-ri-mail-line" title="Confirm your e-mail to publish" />
          <DsAlert color="error" icon="i-ri-close-circle-line" title="The upload failed" />
          <DsButton class="w-fit" variant="soft" @click="toast.add({ title: 'Saved', description: 'Your changes are kept.', color: 'success' })">Show a message</DsButton>
        </div>
      </section>

      <section>
        <h2 class="ds-h2">Menus and windows</h2>
        <div class="flex flex-wrap gap-3">
          <DsMenu :items="menu"><DsButton variant="outline" color="neutral" trailing-icon="i-ri-arrow-down-s-line">Menu</DsButton></DsMenu>
          <DsPopover>
            <DsButton variant="outline" color="neutral">Popover</DsButton>
            <template #content><p class="p-4 w-64 text-sm">Anything can go in here.</p></template>
          </DsPopover>
          <DsButton variant="outline" color="neutral" @click="modal = true">Window</DsButton>
          <DsModal v-model:open="modal" title="Delete this course?" description="It cannot be undone.">
            <template #footer>
              <DsButton variant="ghost" color="neutral" @click="modal = false">Cancel</DsButton>
              <DsButton color="error" @click="modal = false">Delete</DsButton>
            </template>
          </DsModal>
        </div>
      </section>

      <section>
        <h2 class="ds-h2">Navigation and progress</h2>
        <div class="flex flex-col gap-6">
          <DsTabs :items="TABS" :content="false" />
          <DsTabs :items="TABS" :content="false" variant="link" />
          <DsPagination v-model:page="page" :total="90" :items-per-page="10" />
          <DsProgress :model-value="page * 11" />
          <div class="flex flex-wrap items-center gap-3">
            <DsAvatar v-for="size in AVATAR_SIZES" :key="size" :size="size" alt="rOOm" />
            <DsAvatar v-for="eyes in FACE_EYES" :key="eyes" :face="{ color: 'sky', eyes, mouth: 'flat' }" class="size-12" />
            <DsAvatar v-for="mouth in FACE_MOUTHS" :key="mouth" :face="{ color: 'mint', eyes: 'open', mouth }" class="size-12" />
            <DsAvatar alt="rOOm" alive size="3xl" />
            <DsSkeleton class="h-12 w-48" />
          </div>
          <DsSeparator label="or" />
          <DsAccordion :items="[{ label: 'Do I need a board?', content: 'No, the simulator runs in the browser.', defaultOpen: true }, { label: 'Is it free?', content: 'Most courses are.' }]" />
        </div>
      </section>

      <section>
        <h2 class="ds-h2">Cards</h2>
        <div class="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
          <CatalogCourseCardDS v-for="c in samples" :key="c.id" :course="c" />
          <DsCard class="shadow-card">
            <template #header><h3 class="font-bold">Plain card</h3></template>
            <p class="text-muted">For settings, lists and forms.</p>
            <template #footer><DsButton size="sm">Save</DsButton></template>
          </DsCard>
        </div>
      </section>

      <section>
        <h2 class="ds-h2">Workshops</h2>
        <div class="relative h-[560px] rounded-card bg-elevated overflow-hidden max-lg:hidden">
          <workshop-island class="absolute left-[98px] top-4 w-56" title="Island" :count="2">
            <p class="px-4 pb-4 text-sm text-muted">Floats over the workbench, folds into a pill.</p>
          </workshop-island>
          <workshop-chapters class="absolute right-4 top-4 w-64" :chapters="[{ t: 0, title: 'The circuit' }, { t: 65000, title: 'The program' }]" :time="70000" locale="en" />
          <workshop-dock :tray="{ top: 76, left: 98 }" :right="16" more-label="All the components" close-label="Close">
            <workshop-dock-piece v-for="type in DOCK" :key="type" class="overflow-hidden" :title="type"><arduino-part-thumb :type="type" class="size-full" /></workshop-dock-piece>
            <template #end>
              <workshop-dock-piece title="Run" class="bg-primary text-white"><Icon name="i-ri-play-fill" class="size-5" /></workshop-dock-piece>
            </template>
            <template #tray><p class="p-5 text-sm text-muted">Everything else, beside the dock.</p></template>
          </workshop-dock>
        </div>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import { FACE_EYES, FACE_MOUTHS, type CourseCard, type CourseColor, type Theme } from '#shared/types/school';
import type { DsMenuItem } from '~/utils/ds';

definePageMeta({ layout: false });
useHead({ title: 'Design system · rOOm' });

const SWATCHES = ['primary', 'success', 'warning', 'error', 'info', 'text', 'text-muted', 'bg', 'bg-page', 'bg-elevated', 'bg-accented', 'bg-inverted'];
const COLORS = ['primary', 'neutral', 'success', 'warning', 'error', 'info'] as const;
const SIZES = ['xs', 'sm', 'md', 'lg', 'xl'] as const;
const BUTTON_VARIANTS = ['solid', 'soft', 'outline', 'ghost', 'link'] as const;
const TAG_VARIANTS = ['soft', 'solid', 'outline'] as const;
const AVATAR_SIZES = ['3xs', 'sm', 'md', '3xl'] as const;
const DOCK = ['breadboard-400', 'led', 'resistor', 'pushbutton', 'servo'] as const;
const CHIPS = ['All', 'LEDs', 'Sensors', 'Robotics'];
const TABS = [{ label: 'About', value: 'about' }, { label: 'Tools', value: 'tools' }, { label: 'Reviews', value: 'reviews' }];
const LEVEL_ITEMS = [{ label: 'Beginner', value: 'beginner' }, { label: 'Intermediate', value: 'intermediate' }, { label: 'Advanced', value: 'advanced' }];
const VISIBILITY_ITEMS = [
  { label: 'Public', value: 'public', description: 'Anyone can find it.' },
  { label: 'Unlisted', value: 'unlisted', description: 'Only with the link.' },
];

const toast = useToast();
const chip = ref('All');
const cardColor = ref<CourseColor | null>(null);
const modal = ref(false);
const page = ref(3);
const form = reactive({
  password: '',
  title: '', search: '', level: 'beginner', email: 'ada@', description: '', ohms: 220, visibility: 'public', checked: true, featured: true,
});
const menu: DsMenuItem[][] = [
  [{ label: '@ada', type: 'label' }],
  [{ label: 'Edit', icon: 'i-ri-edit-line' }, { label: 'Duplicate', icon: 'i-ri-file-copy-line' }],
  [{ label: 'Delete', icon: 'i-ri-delete-bin-line', disabled: true }],
];

const theme = (slug: string, name: string): Theme => ({ id: slug, slug, name, name_fr: name });
const author = { id: 'u1', username: 'room', name: 'rOOm courses', face: defaultFace('room'), bio: '' };

function make(over: Partial<CourseCard>): CourseCard {
  return {
    id: Math.random().toString(36).slice(2), slug: 'demo', title: 'Course', description: '',
    kind: 'course', type: 'single', workshop: 'arduino', access: 'free', status: 'public', level: 'beginner',
    language: 'en', board: 'uno', themes: [], duration: 900000, author, color: null,
    featured: false, published_at: '2023-05-20', created: '2023-05-20',
    stats: { learners: 1200, completed: 0, useful: 0, notUseful: 0 }, ...over,
  };
}

const samples: CourseCard[] = [
  make({ title: 'Blink an LED', themes: [theme('leds', 'LEDs & displays')], level: 'beginner', access: 'free', duration: 900000 }),
  make({ title: 'Read a temperature sensor', themes: [theme('sensors', 'Sensors')], level: 'intermediate', access: 'premium', duration: 1320000, published_at: '2023-02-04' }),
  make({ title: 'Robot car obstacle avoidance', themes: [theme('robotics', 'Robotics')], level: 'advanced', access: 'premium', duration: 2400000, published_at: '2023-01-29' }),
];
</script>

<style scoped>
@reference "tailwindcss";
.ds-h2 { @apply text-xl font-extrabold mb-4; }
</style>
