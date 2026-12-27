import type { ProductDetail } from '#shared/types/shop';

/** A product, with the public courses it is useful for. */
export default defineEventHandler(async (event): Promise<ProductDetail> => {
  const pb = await adminPb();
  const products = (await publicProducts(pb)).map(toProduct);
  const product = products.find(p => p.slug === getRouterParam(event, 'slug'));
  if (!product) throw createError({ statusCode: 404, statusMessage: 'Not found' });

  const { items } = await pb.collection('courses').getList(1, 200, { filter: `status = "public" && ${LISTED}`, sort: '-featured,-published_at', expand: COURSE_EXPAND });
  const partOf = (slug: string) => products.find(p => p.slug === slug)?.part;
  const useful = items.filter(course => servesCourse(product, parseParts(course.parts).map(p => p.type), partOf)).slice(0, 6);
  return { ...product, courses: await toCourseCards(pb, useful) };
});
