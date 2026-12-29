<template>
  <div class="w-full max-w-6xl mx-auto px-4 sm:px-6 py-8 pb-16 flex flex-col gap-6">
    <CatalogBackLink to="/shop" :label="$t('shop.title')" />
    <DsHeading :title="$t('shop.cart.title')" />

    <CatalogIdeas v-if="!rows.length" about="products" icon="i-ri-shopping-bag-3-line" :text="$t('shop.cart.empty')">
      <DsButton :to="localePath('/shop')">{{ $t('shop.cart.browse') }}</DsButton>
    </CatalogIdeas>

    <div v-else class="grid gap-8 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_400px] items-start">
      <section class="flex flex-col gap-3">
        <article v-for="{ product, count } in rows" :key="product.slug" class="flex flex-wrap items-center gap-4 rounded-card bg-default dark:bg-elevated shadow-card p-4" data-testid="cart-line">
          <span class="grid place-items-center size-20 shrink-0 rounded-2xl p-2" :style="{ backgroundColor: COURSE_COLOR_STYLES[product.color].bg }">
            <ShopPicture :product="product" class="size-full" />
          </span>
          <div class="grow basis-40 min-w-0">
            <NuxtLink :to="localePath(`/shop/${product.slug}`)" class="text-lg font-extrabold leading-tight hover:underline">{{ productName(product, locale) }}</NuxtLink>
            <p class="text-sm text-muted">{{ formatPrice(product.price, locale) }}</p>
            <p v-if="count > product.stock" class="text-sm text-error-ink">{{ $t('shop.cart.short', product.stock) }}</p>
          </div>
          <DsNumberInput
            :model-value="count" :min="1" :max="Math.max(1, Math.min(product.stock, MAX_PER_LINE))" class="w-20" :aria-label="$t('shop.cart.count')"
            @update:model-value="value => set(product.slug, value ?? 1)" />
          <p class="w-24 text-right font-extrabold">{{ formatPrice(product.price * count, locale) }}</p>
          <DsButton color="neutral" variant="ghost" icon="i-ri-delete-bin-line" :aria-label="$t('shop.cart.remove')" @click="remove(product.slug)" />
        </article>
      </section>

      <aside class="flex flex-col gap-5 rounded-card border border-default p-4 sm:p-6">
        <div class="flex items-baseline justify-between gap-4">
          <h2 class="text-lg font-extrabold">{{ $t('shop.cart.total') }}</h2>
          <p class="text-2xl font-extrabold" data-testid="cart-total">{{ formatPrice(total, locale) }}</p>
        </div>
        <DsAlert color="info" icon="i-ri-information-line" :description="$t('shop.checkout.payment')" />

        <DsButton v-if="!user" block size="lg" :to="{ path: localePath('/login'), query: { redirect: route.fullPath } }">{{ $t('shop.checkout.signIn') }}</DsButton>
        <DsAlert v-else-if="!user.verified" color="warning" icon="i-ri-mail-line" :description="$t('shop.checkout.verify')" />
        <DsForm v-else :schema="schema" :state="state" class="flex flex-col gap-4" @submit="order">
          <DsField :label="$t('shop.checkout.name')" name="name" required><DsInput v-model="state.name" autocomplete="name" :maxlength="120" /></DsField>
          <DsField :label="$t('shop.checkout.address')" name="address" required><DsInput v-model="state.address" autocomplete="street-address" :maxlength="300" /></DsField>
          <div class="grid gap-4 grid-cols-[7rem_minmax(0,1fr)]">
            <DsField :label="$t('shop.checkout.postal')" name="postal"><DsInput v-model="state.postal" autocomplete="postal-code" :maxlength="20" /></DsField>
            <DsField :label="$t('shop.checkout.city')" name="city" required><DsInput v-model="state.city" autocomplete="address-level2" :maxlength="120" /></DsField>
          </div>
          <DsField :label="$t('shop.checkout.country')" name="country" required><DsInput v-model="state.country" autocomplete="country-name" :maxlength="80" /></DsField>
          <DsField :label="$t('shop.checkout.phone')" name="phone"><DsInput v-model="state.phone" type="tel" autocomplete="tel" :maxlength="40" /></DsField>
          <DsField :label="$t('shop.checkout.note')" name="note"><DsTextarea v-model="state.note" :rows="2" :maxlength="1000" /></DsField>
          <DsAlert v-if="problem" color="error" :description="problem" />
          <DsButton type="submit" size="lg" block :loading="busy">{{ $t('shop.checkout.send') }}</DsButton>
        </DsForm>
      </aside>
    </div>
  </div>
</template>

<script setup lang="ts">
import { z } from 'zod';
import type { Order } from '#shared/types/shop';

const { t, locale } = useI18n();
const localePath = useLocalePath();
const route = useRoute();
const toast = useToast();
const user = useAuthUser();
useHead({ title: () => t('shop.cart.title') });

const { lines, set, remove, clear } = useCart();
const { data: products, refresh } = await useProducts();
// Prices and stocks as they are now, not as they were when the shop was opened.
onMounted(() => { void refresh(); });

const rows = computed(() => lines.value.flatMap(({ slug, count }) => {
  const product = products.value.find(p => p.slug === slug);
  return product ? [{ product, count }] : [];
}));
const total = computed(() => orderTotal(rows.value.map(({ product, count }) => ({ price: product.price, count }))));

const state = reactive({ name: user.value?.name ?? '', address: '', postal: '', city: '', country: '', phone: '', note: '' });
const required = () => z.string().trim().min(1, t('shop.checkout.required'));
const schema = computed(() => z.object({
  name: required(), address: required(), city: required(), country: required(), postal: z.string(), phone: z.string(), note: z.string(),
}));

const busy = ref(false);
const problem = ref('');
async function order() {
  busy.value = true;
  problem.value = '';
  try {
    const body = { lines: rows.value.map(({ product, count }) => ({ slug: product.slug, count })), total: total.value, delivery: state };
    const placed = await $fetch<Order>('/api/shop/orders', { method: 'POST', body });
    clear();
    void refresh();
    toast.add({ title: t('shop.checkout.done', { number: placed.number }), color: 'success' });
    await navigateTo(localePath('/me/orders'));
  } catch (error) {
    const code = (error as { data?: { data?: { code?: string } } }).data?.data?.code;
    if (code === 'stock' || code === 'price') await refresh();
    problem.value = t(code === 'stock' ? 'shop.checkout.stock' : code === 'price' ? 'shop.checkout.price' : code === 'waiting' ? 'shop.checkout.waiting' : 'shop.checkout.failed');
  } finally {
    busy.value = false;
  }
}
</script>
