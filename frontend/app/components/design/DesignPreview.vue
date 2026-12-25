<template>
  <div class="relative w-full h-full min-h-64 rounded-card overflow-hidden" data-testid="design-preview">
    <DesignViewport v-if="kernel && model" ref="viewport" :model="model" :kernel="kernel" :selection="[]" readonly :dark="dark" />
    <p v-else class="absolute inset-0 grid place-items-center text-sm text-muted">
      {{ failed || bad ? (fr ? 'Aperçu indisponible.' : 'Preview unavailable.') : (fr ? 'Chargement de l’aperçu…' : 'Loading the preview…') }}
    </p>
  </div>
</template>

<script setup lang="ts">
import { checkModel } from '~/lib/design/model';
import { TEMPLATE_REFS } from '~/lib/design/templates';
import DesignViewport from './DesignViewport.vue';

/** A 3D model to look at and turn, outside the workshop. `document` is what the account holds: it is checked first. */
const props = defineProps<{ document: unknown }>();

const { locale } = useI18n();
const fr = computed(() => locale.value === 'fr');
const dark = computed(() => useColorMode().value === 'dark');
const { kernel, failed } = useDesignKernel();
const viewport = ref<InstanceType<typeof DesignViewport>>();

const checked = computed(() => checkModel(props.document, TEMPLATE_REFS));
const model = computed(() => ('model' in checked.value ? checked.value.model : null));
const bad = computed(() => !model.value);

watch([kernel, model], () => nextTick(() => viewport.value?.fit()), { flush: 'post' });
</script>
