import { z } from 'zod';
import {
  createDetailsCoreSchema,
  createPageSchema,
  detailsFieldSchemas,
  enrichmentFieldSchemas,
  productIdSchema,
  productSummarySchema,
  reviewSchema,
  summaryFieldSchemas,
} from './productSchema.js';

// ---------------------------------------------------------------------------
// Public mappers
// ---------------------------------------------------------------------------

/**
 * Phase 1: validates the page envelope (all-or-nothing), then each product
 * separately. Products with invalid required fields are excluded; valid ones
 * keep their order. An invalid thumbnail is dropped, not the product.
 */
export function mapSummaryPage(data, expectedSkip) {
  const page = createPageSchema(expectedSkip).parse(data);
  const validProducts = [];
  let rejectedCount = 0;

  for (const rawProduct of page.products) {
    const result = productSummarySchema.safeParse(rawProduct);
    if (!result.success) {
      rejectedCount += 1;
      continue;
    }
    const optional = pickValidFields(rawProduct, summaryFieldSchemas, result.data.id);
    rejectedCount += optional.rejectedCount;
    validProducts.push({ ...result.data, ...optional.fields });
  }

  reportRejected('Phase 1 summaries', rejectedCount);
  throwIfNoValidProducts(page.products.length, validProducts.length);

  return { ...page, products: dedupeById(validProducts) };
}

/**
 * Phase 2: validates the page envelope (all-or-nothing), then each item.
 * Items with an invalid id are excluded; invalid optional fields are dropped.
 * An item with a valid id and no valid optional fields is kept as { id }.
 * Duplicate ids are left to mergeProducts, which uses the first item.
 */
export function mapEnrichmentPage(data, expectedSkip) {
  const page = createPageSchema(expectedSkip).parse(data);
  const validItems = [];
  let rejectedCount = 0;

  for (const rawItem of page.products) {
    const idResult = productIdSchema.safeParse(rawItem?.id);
    if (!idResult.success) {
      rejectedCount += 1;
      continue;
    }
    const optional = pickValidFields(rawItem, enrichmentFieldSchemas, idResult.data);
    rejectedCount += optional.rejectedCount;
    validItems.push({ id: idResult.data, ...optional.fields });
  }

  reportRejected('Phase 2 enrichment', rejectedCount);
  throwIfNoValidProducts(page.products.length, validItems.length);

  return { ...page, products: validItems };
}

/**
 * Product details: id, title and price are required (all-or-nothing) and the
 * id must match the requested one. Invalid optional fields and reviews are
 * dropped.
 */
export function mapProductDetails(data, expectedId) {
  const core = createDetailsCoreSchema(expectedId).parse(data);
  const optional = pickValidFields(data, detailsFieldSchemas, core.id);
  const product = { ...core, ...optional.fields };

  const reviews = pickValidReviews(data.reviews);
  if (reviews.list !== undefined) {
    product.reviews = reviews.list;
  }

  reportRejected('Product details', optional.rejectedCount + reviews.rejectedCount);

  return product;
}

/**
 * Removes duplicate products by id, keeping the first occurrence and the
 * original order.
 */
export function dedupeById(products) {
  const seenIds = new Set();
  const uniqueProducts = [];

  for (const product of products) {
    if (seenIds.has(product.id)) {
      continue;
    }
    seenIds.add(product.id);
    uniqueProducts.push(product);
  }

  return uniqueProducts;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Copies each present and valid optional field. Absent fields are skipped and
 * not counted; present but invalid ones are dropped, counted and reported with
 * the validated product id and the field name (never the value).
 */
function pickValidFields(rawProduct, fieldSchemas, productId) {
  const fields = {};
  let rejectedCount = 0;

  for (const [fieldName, schema] of Object.entries(fieldSchemas)) {
    const value = rawProduct[fieldName];
    if (value === undefined) {
      continue;
    }

    const result = schema.safeParse(value);
    if (result.success) {
      fields[fieldName] = result.data;
    } else {
      rejectedCount += 1;

      console.warn('[products] Invalid optional field', {
        productId,
        field: fieldName,
      });
    }
  }

  return { fields, rejectedCount };
}

/**
 * Returns the valid reviews (list is undefined when the field is absent or is
 * not an array) and the number of present but invalid values dropped.
 */
function pickValidReviews(rawReviews) {
  if (rawReviews === undefined) {
    return { list: undefined, rejectedCount: 0 };
  }
  if (!Array.isArray(rawReviews)) {
    return { list: undefined, rejectedCount: 1 };
  }

  const list = [];
  let rejectedCount = 0;
  for (const rawReview of rawReviews) {
    const result = reviewSchema.safeParse(rawReview);
    if (result.success) {
      list.push(result.data);
    } else {
      rejectedCount += 1;
    }
  }

  return { list, rejectedCount };
}

/**
 * A non-empty response with no valid products is a validation failure, not an
 * empty catalogue.
 */
function throwIfNoValidProducts(receivedCount, validCount) {
  if (receivedCount > 0 && validCount === 0) {
    throw new z.ZodError([
      { code: 'custom', path: ['products'], message: 'Response contains no valid products' },
    ]);
  }
}

/** Logs one coarse warning per response. No API values are included. */
function reportRejected(context, rejectedCount) {
  if (rejectedCount > 0) {
    console.warn(`[products] ${context}: ${rejectedCount} rejected`);
  }
}
