import { z } from 'zod';

export const PAGE_SIZE = 16;

// ---------------------------------------------------------------------------
// Building blocks
// ---------------------------------------------------------------------------

const nonEmptyString = z.string().refine((value) => value.trim() !== '', {
  message: 'Must not be empty',
});

const httpsUrl = z.url({ protocol: /^https$/, message: 'Must be an https URL' });

// z.int() only accepts safe integers.
export const productIdSchema = z.int().positive();
const price = z.number().min(0);
const productRating = z.number().min(0).max(5);
const stock = z.int().min(0);

// ---------------------------------------------------------------------------
// Request inputs
// ---------------------------------------------------------------------------

export const pageInputSchema = z
  .int()
  .positive()
  .refine((page) => Number.isSafeInteger((page - 1) * PAGE_SIZE), {
    message: 'Page produces an invalid offset',
  });

// ---------------------------------------------------------------------------
// Page envelope (all-or-nothing)
// ---------------------------------------------------------------------------

/**
 * Validates the structure and pagination metadata of a product page.
 * Products are left as unknown values: each one is validated separately, so
 * the checks below use the raw number of products.
 */
export function createPageSchema(expectedSkip) {
  return z
    .object({
      products: z.array(z.unknown()).max(PAGE_SIZE),
      total: z.int().min(0),
      skip: z.int().min(0),
      limit: z.int().min(0).max(PAGE_SIZE),
    })
    .refine((page) => page.skip === expectedSkip, {
      message: 'Skip does not match the requested offset',
      path: ['skip'],
    })
    // A page can never hold more products than remain after skip. Fewer is
    // accepted, so a partial but usable response is not rejected.
    .refine((page) => page.products.length <= Math.max(0, page.total - page.skip), {
      message: 'More products than remain after skip',
      path: ['products'],
    });
}

// ---------------------------------------------------------------------------
// Phase 1 — product summary
// ---------------------------------------------------------------------------

// Required fields (all-or-nothing per product).
export const productSummarySchema = z.object({
  id: productIdSchema,
  title: nonEmptyString,
  price,
});

// Optional: an invalid thumbnail is discarded and the card shows a fallback.
export const summaryFieldSchemas = {
  thumbnail: httpsUrl,
};

// ---------------------------------------------------------------------------
// Phase 2 — enrichment
// ---------------------------------------------------------------------------

// Optional fields, validated one by one. Invalid values are discarded.
export const enrichmentFieldSchemas = {
  rating: productRating,
  stock,
  brand: nonEmptyString,
};

// ---------------------------------------------------------------------------
// Product details
// ---------------------------------------------------------------------------

/**
 * Required details fields (all-or-nothing), including a check that the
 * response belongs to the requested product.
 */
export function createDetailsCoreSchema(expectedId) {
  return z
    .object({
      id: productIdSchema,
      title: nonEmptyString,
      price,
    })
    .refine((product) => product.id === expectedId, {
      message: 'Product id does not match the requested id',
      path: ['id'],
    });
}

// Optional details fields, validated one by one. Invalid values are discarded.
// Arrays (images, tags) are all-or-nothing per field.
export const detailsFieldSchemas = {
  thumbnail: httpsUrl,
  images: z.array(httpsUrl),
  description: nonEmptyString,
  brand: nonEmptyString,
  category: nonEmptyString,
  discountPercentage: z.number().min(0).max(100),
  rating: productRating,
  stock,
  availabilityStatus: nonEmptyString,
  sku: nonEmptyString,
  weight: z.number().positive(),
  dimensions: z.object({
    width: z.number().positive(),
    height: z.number().positive(),
    depth: z.number().positive(),
  }),
  tags: z.array(nonEmptyString),
  warrantyInformation: nonEmptyString,
  shippingInformation: nonEmptyString,
  returnPolicy: nonEmptyString,
  minimumOrderQuantity: z.int().min(1),
};

// Unknown keys such as reviewerEmail are stripped by z.object.
// A review must have a rating or a comment to be useful.
export const reviewSchema = z
  .object({
    rating: z.int().min(1).max(5).optional(),
    comment: nonEmptyString.optional(),
    date: z.iso.datetime().optional(),
    reviewerName: nonEmptyString.optional(),
  })
  .refine((review) => review.rating !== undefined || review.comment !== undefined, {
    message: 'Review has no rating or comment',
  });

// ---------------------------------------------------------------------------
// URL values
// ---------------------------------------------------------------------------

/**
 * Converts a URL value (route or query parameter) to an integer validated by
 * `schema`, or returns null. Only plain digits are accepted, so values such
 * as "abc", "1.5", "-1", "1e2" or "0x3" are rejected.
 */
export function parseIntegerParam(rawValue, schema) {
  if (typeof rawValue !== 'string' || !/^\d+$/.test(rawValue)) {
    return null;
  }
  const result = schema.safeParse(Number(rawValue));
  return result.success ? result.data : null;
}
