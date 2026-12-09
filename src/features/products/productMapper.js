import { z } from 'zod';
import {
  createDetailsCoreSchema,
  createPageSchema,
  detailsFieldSchemas,
  enrichmentFieldSchemas,
  productIdSchema,
  productSummarySchema,
  reviewSchema,
} from './productSchema.js';

// ---------------------------------------------------------------------------
// Public mappers
// ---------------------------------------------------------------------------

/**
 * Phase 1: validates the page envelope (all-or-nothing), then each product
 * separately. Invalid products are excluded; valid ones keep their order.
 */
export function mapSummaryPage(data, expectedSkip) {
  const page = createPageSchema(expectedSkip).parse(data);
  const validProducts = [];
  const rejected = [];

  page.products.forEach((rawProduct, index) => {
    const result = productSummarySchema.safeParse(rawProduct);
    if (result.success) {
      validProducts.push(result.data);
    } else {
      rejected.push({ index, id: readValidId(rawProduct), error: result.error });
    }
  });

  reportRejected('Phase 1 summaries', rejected);
  throwIfNoValidProducts(page.products.length, validProducts.length);

  return {
    products: dedupeById(validProducts),
    total: page.total,
    skip: page.skip,
    limit: page.limit,
  };
}

/**
 * Phase 2: validates the page envelope (all-or-nothing), then each item.
 * Items with an invalid id are excluded; invalid optional fields are dropped.
 * An item with a valid id and no valid optional fields is kept as { id }.
 */
export function mapEnrichmentPage(data, expectedSkip) {
  const page = createPageSchema(expectedSkip).parse(data);
  const validItems = [];
  const rejected = [];

  page.products.forEach((rawItem, index) => {
    const idResult = productIdSchema.safeParse(rawItem?.id);
    if (!idResult.success) {
      rejected.push({ index, id: null, field: 'id', error: idResult.error });
      return;
    }

    const id = idResult.data;
    const fields = pickValidFields(rawItem, enrichmentFieldSchemas, id, rejected);
    validItems.push({ id, ...fields });
  });

  reportRejected('Phase 2 enrichment', rejected);
  throwIfNoValidProducts(page.products.length, validItems.length);

  return {
    products: dedupeById(validItems),
    total: page.total,
    skip: page.skip,
    limit: page.limit,
  };
}

/**
 * Product details: id, title and price are required (all-or-nothing) and the
 * id must match the requested one. Invalid optional fields and reviews are
 * dropped.
 */
export function mapProductDetails(data, expectedId) {
  const core = createDetailsCoreSchema(expectedId).parse(data);
  const rejected = [];

  const fields = pickValidFields(data, detailsFieldSchemas, core.id, rejected);
  const product = { ...core, ...fields };

  const reviews = pickValidReviews(data.reviews, core.id, rejected);
  if (reviews !== undefined) {
    product.reviews = reviews;
  }

  reportRejected('Product details', rejected);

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
 * Copies each present and valid optional field. Absent fields are skipped
 * silently; invalid ones are added to `rejected`.
 */
function pickValidFields(rawProduct, fieldSchemas, productId, rejected) {
  const fields = {};

  for (const [fieldName, schema] of Object.entries(fieldSchemas)) {
    const value = rawProduct[fieldName];
    if (value === undefined) {
      continue;
    }

    const result = schema.safeParse(value);
    if (result.success) {
      fields[fieldName] = result.data;
    } else {
      rejected.push({ id: productId, field: fieldName, error: result.error });
    }
  }

  return fields;
}

/**
 * Returns the valid reviews, or undefined when the field is absent or is not
 * an array. Invalid reviews are added to `rejected`.
 */
function pickValidReviews(rawReviews, productId, rejected) {
  if (rawReviews === undefined) {
    return undefined;
  }

  if (!Array.isArray(rawReviews)) {
    const error = new z.ZodError([
      { code: 'custom', path: [], message: 'Reviews must be an array' },
    ]);
    rejected.push({ id: productId, field: 'reviews', error });
    return undefined;
  }

  const validReviews = [];
  rawReviews.forEach((rawReview, index) => {
    const result = reviewSchema.safeParse(rawReview);
    if (result.success) {
      validReviews.push(result.data);
    } else {
      rejected.push({ id: productId, field: 'reviews', index, error: result.error });
    }
  });

  return validReviews;
}

/** Returns the raw id if it is a valid product id, otherwise null. */
function readValidId(rawProduct) {
  const result = productIdSchema.safeParse(rawProduct?.id);
  return result.success ? result.data : null;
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

/**
 * Logs one warning per response listing rejected products, fields and reviews.
 *
 * Raw API values are never logged. Each part of an entry comes from a safe
 * source:
 * - index: array position.
 * - id: only set after it passed validation (otherwise null).
 * - field: a key of our own field schemas.
 * - issue path: keys we declared in our schemas plus array indexes
 *   (z.object strips unknown keys without reporting them).
 * - issue text: our own static message for custom issues (refine and
 *   hand-built errors); Zod's fixed issue code for everything else.
 *   Zod's default messages are deliberately not used.
 */
function reportRejected(context, rejected) {
  if (rejected.length === 0) {
    return;
  }

  const entries = rejected.map((rejection) => {
    const entry = {};
    if (rejection.index !== undefined) {
      entry.index = rejection.index;
    }
    if (rejection.id !== undefined) {
      entry.id = rejection.id;
    }
    if (rejection.field !== undefined) {
      entry.field = rejection.field;
    }
    entry.issues = rejection.error.issues.map((issue) => {
      const text = issue.code === 'custom' ? issue.message : issue.code;
      const path = issue.path.join('.');
      return path === '' ? text : `${path}: ${text}`;
    });
    return entry;
  });

  console.warn(`[products] ${context}: ${rejected.length} rejected`, entries);
}
