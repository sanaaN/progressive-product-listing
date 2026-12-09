/**
 * Merges Phase 2 enrichment items into the Phase 1 product list by id.
 *
 * Phase 1 is the source of truth:
 * - The result has exactly the Phase 1 products, in the same order.
 * - Phase 1 fields (id, title, price, thumbnail) are never overwritten.
 * - Enrichment items whose id is not in Phase 1 are ignored.
 * - Products without enrichment are kept unchanged.
 *
 * The inputs are not modified; a new array is returned.
 */
export function mergeProducts(products, enrichmentItems) {
  const enrichmentById = new Map();
  for (const item of enrichmentItems) {
    if (!enrichmentById.has(item.id)) {
      enrichmentById.set(item.id, item);
    }
  }

  const mergedProducts = [];
  for (const product of products) {
    const enrichment = enrichmentById.get(product.id);
    if (enrichment === undefined) {
      mergedProducts.push(product);
      continue;
    }

    // Phase 1 fields are spread last, so they always win over enrichment.
    mergedProducts.push({ ...enrichment, ...product });
  }

  return mergedProducts;
}
