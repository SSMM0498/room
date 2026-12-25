<template>
  <div class="flex flex-col gap-4">
    <DsButton icon="i-ri-add-line" class="self-start" @click="edit(null)">{{ $t('shop.admin.newProduct') }}</DsButton>
    <DsAlert v-if="problem && !open" color="error" :title="problem" />
    <p v-if="!products" class="text-muted">{{ $t('admin.loading') }}</p>
    <p v-else-if="!products.length" class="text-muted">{{ $t('shop.admin.noProducts') }}</p>

    <article v-for="product in products" :key="product.id" class="flex flex-wrap items-center gap-x-5 gap-y-3 rounded-card bg-default dark:bg-elevated shadow-card p-4" data-testid="admin-product">
      <span class="grid place-items-center size-14 shrink-0 rounded-2xl p-2" :style="{ backgroundColor: COURSE_COLOR_STYLES[product.color].bg }">
        <Icon v-if="product.category === 'kit'" name="i-ri-inbox-archive-line" class="size-7 text-ink" />
        <ShopPicture v-else :product="product" class="size-full" />
      </span>
      <div class="grow basis-48 min-w-0">
        <h3 class="font-extrabold">{{ productName(product, locale) }}</h3>
        <DsTag size="sm" :color="product.status === 'public' ? 'success' : 'neutral'">{{ $t(`admin.catalog.pathStatus.${product.status}`) }}</DsTag>
      </div>
      <p class="font-extrabold w-24 text-right">{{ formatPrice(product.price, locale) }}</p>
      <p class="text-sm w-28 text-right" :class="product.stock ? 'text-muted' : 'text-error-ink font-semibold'">{{ $t('shop.admin.inStock', product.stock) }}</p>
      <DsButton size="sm" color="neutral" variant="soft" @click="edit(product)">{{ $t('community.dashboard.edit') }}</DsButton>
    </article>

    <DsModal v-model:open="open" size="lg" :title="$t(form.id ? 'shop.admin.editProduct' : 'shop.admin.newProduct')">
      <template #body>
        <form id="product" class="flex flex-col gap-4" @submit.prevent="save">
          <DsAlert v-if="problem" color="error" :description="problem" />
          <div class="grid gap-4 sm:grid-cols-2">
            <DsField :label="$t('admin.themes.name')" required><DsInput v-model="form.name" :maxlength="120" /></DsField>
            <DsField :label="$t('admin.themes.nameFr')"><DsInput v-model="form.name_fr" :maxlength="120" /></DsField>
            <DsField :label="$t('shop.admin.description')"><DsTextarea v-model="form.description" :rows="3" :maxlength="5000" /></DsField>
            <DsField :label="$t('shop.admin.descriptionFr')"><DsTextarea v-model="form.description_fr" :rows="3" :maxlength="5000" /></DsField>
            <DsField :label="$t('shop.admin.price', { currency: SHOP_CURRENCY })" required><DsNumberInput v-model="price" :min="0" :max="100000" :step="0.01" /></DsField>
            <DsField :label="$t('shop.admin.stock')" required><DsNumberInput v-model="form.stock" :min="0" :max="100000" /></DsField>
            <DsField :label="$t('shop.admin.category')"><DsSelect v-model="form.category" class="w-full" :items="categoryItems" /></DsField>
            <DsField :label="$t('admin.catalog.status')"><DsSelect v-model="form.status" class="w-full" :items="statusItems" /></DsField>
          </div>
          <DsField v-if="form.category === 'component'" :label="$t('shop.admin.part')" :hint="$t('shop.admin.partHint')">
            <DsSelect v-model="form.part" class="w-full" :items="partItems" :placeholder="$t('shop.admin.noPart')" />
          </DsField>
          <DsField v-else :label="$t('shop.contents')">
            <div class="flex flex-col gap-2">
              <div v-for="(line, i) in form.contents" :key="line.slug" class="flex items-center gap-3">
                <span class="grow">{{ nameOf(line.slug) }}</span>
                <DsNumberInput v-model="line.count" :min="1" :max="MAX_PER_LINE" size="sm" class="w-20" :aria-label="$t('shop.cart.count')" />
                <DsButton size="sm" variant="ghost" color="neutral" icon="i-ri-delete-bin-line" :aria-label="$t('shop.cart.remove')" @click="form.contents.splice(i, 1)" />
              </div>
              <DsSelect :key="form.contents.length" class="w-full" :items="contentItems" :placeholder="$t('shop.admin.addContent')" @update:model-value="slug => form.contents.push({ slug, count: 1 })" />
            </div>
          </DsField>
          <DsField :label="$t('shop.admin.color')"><CatalogColorPicker v-model="form.color" fallback="sky" /></DsField>
          <DsField :label="$t('shop.admin.themes')"><CommunityThemePicker v-model="form.themes" /></DsField>
        </form>
      </template>
      <template #footer>
        <DsButton variant="ghost" color="neutral" @click="open = false">{{ $t('community.cancel') }}</DsButton>
        <DsButton type="submit" form="product" :loading="busy" :disabled="!form.name.trim()">{{ $t('community.save') }}</DsButton>
      </template>
    </DsModal>
  </div>
</template>

<script setup lang="ts">
import type { CourseColor } from '#shared/types/school';
import { PRODUCT_CATEGORIES, PRODUCT_STATUSES, type AdminProduct, type KitLine, type ProductCategory, type ProductStatus } from '#shared/types/shop';
import { COMPONENT_CATALOG } from '~/lib/arduino/parts';
import { getApiErrorMessage } from '~/utils/api-error';

const { t, locale } = useI18n();
const route = useRoute();
const admin = useAdmin();
const { data: products, refresh } = await useAsyncData('admin-products', () => admin.products(), { server: false });

const blank = () => ({
  id: '', name: '', name_fr: '', description: '', description_fr: '', price: 0, stock: 0, category: 'component' as ProductCategory,
  status: 'draft' as ProductStatus, part: '', color: 'sky' as CourseColor | null, contents: [] as KitLine[], themes: [] as string[],
});
const form = ref(blank());
const open = ref(false);
const busy = ref(false);
const problem = ref('');
// Typed in units, kept in cents.
const price = computed({ get: () => form.value.price / 100, set: (value) => { form.value.price = Math.round((value ?? 0) * 100); } });

const nameOf = (slug: string) => {
  const found = products.value?.find(p => p.slug === slug);
  return found ? productName(found, locale.value) : slug;
};
const categoryItems = computed(() => PRODUCT_CATEGORIES.map(value => ({ value, label: t(`shop.category.${value}`) })));
const statusItems = computed(() => PRODUCT_STATUSES.map(value => ({ value, label: t(`admin.catalog.pathStatus.${value}`) })));
const partItems = computed(() => [
  { value: 'arduino-uno', label: 'Arduino Uno' },
  ...COMPONENT_CATALOG.map(item => ({ value: item.type as string, label: locale.value === 'fr' ? item.nameFr : item.nameEn })),
  { value: 'jumper-wires', label: t('shop.admin.wires') },
  { value: 'usb-cable', label: t('shop.admin.cable') },
]);
const contentItems = computed(() => (products.value ?? [])
  .filter(p => p.category === 'component' && !form.value.contents.some(line => line.slug === p.slug))
  .map(p => ({ value: p.slug, label: productName(p, locale.value) })));

function edit(product: AdminProduct | null) {
  problem.value = '';
  form.value = product
    ? { ...blank(), ...product, contents: product.contents.map(line => ({ ...line })), themes: product.themes.map(theme => theme.id) }
    : blank();
  open.value = true;
}
// "Create > Product" of the header.
watch(() => route.query.create, (asked) => { if (asked) edit(null); }, { immediate: true });

async function save() {
  busy.value = true;
  problem.value = '';
  const { id, name, name_fr, description, description_fr, stock, category, status, part, color, contents, themes } = form.value;
  const body = {
    name, name_fr, description, description_fr, price: form.value.price, stock, category, status, color, themes,
    part: category === 'component' ? part : '', contents: category === 'kit' ? contents : [],
  };
  try {
    await (id ? admin.updateProduct(id, body) : admin.createProduct(body));
    open.value = false;
    await refresh();
  } catch (error) {
    problem.value = getApiErrorMessage(error, t('community.error'));
  } finally {
    busy.value = false;
  }
}
</script>
