import { fetchClient } from '../../api/fetchClient.js';
import { mapEnrichmentPage, mapProductDetails, mapSummaryPage } from './productMapper.js';
import { PAGE_SIZE, pageInputSchema, productIdInputSchema } from './productSchema.js';

export { PAGE_SIZE };

const BASE_URL = 'https://dummyjson.com';

/** Page numbering starts at 1. */
export function getOffset(page) {
  return (page - 1) * PAGE_SIZE;
}

/**
 * Phase 1: ids, titles, prices and thumbnails for one page.
 * Invalid input rejects before any request is made.
 */
export async function fetchProductSummaries(page, { signal } = {}) {
  const validPage = pageInputSchema.parse(page);
  const offset = getOffset(validPage);
  const url = `${BASE_URL}/products?limit=${PAGE_SIZE}&skip=${offset}&select=title,price,thumbnail`;

  const data = await fetchClient(url, { signal });
  return mapSummaryPage(data, offset);
}

/**
 * Phase 2: full products for one page, mapped to enrichment fields only.
 * Invalid input rejects before any request is made.
 */
export async function fetchProductEnrichment(page, { signal } = {}) {
  const validPage = pageInputSchema.parse(page);
  const offset = getOffset(validPage);
  const url = `${BASE_URL}/products?limit=${PAGE_SIZE}&skip=${offset}`;

  const data = await fetchClient(url, { signal });
  return mapEnrichmentPage(data, offset);
}

/**
 * Product details for one product id.
 * Invalid input rejects before any request is made.
 */
export async function fetchProduct(id, { signal } = {}) {
  const validId = productIdInputSchema.parse(id);
  const url = `${BASE_URL}/products/${validId}`;

  const data = await fetchClient(url, { signal });
  return mapProductDetails(data, validId);
}
