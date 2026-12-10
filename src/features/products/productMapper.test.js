import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ZodError } from 'zod';
import {
  dedupeById,
  mapEnrichmentPage,
  mapProductDetails,
  mapSummaryPage,
} from './productMapper.js';

// ---------------------------------------------------------------------------
// Fixtures: realistic raw API data, including fields the app must not keep.
// ---------------------------------------------------------------------------

function makeApiSummary(overrides = {}) {
  return {
    id: 1,
    title: 'Essence Mascara Lash Princess',
    price: 9.99,
    thumbnail: 'https://cdn.dummyjson.com/product-images/1/thumbnail.webp',
    ...overrides,
  };
}

function makeApiReview(overrides = {}) {
  return {
    rating: 4,
    comment: 'Very satisfied!',
    date: '2025-04-30T09:41:02.053Z',
    reviewerName: 'Eleanor Collins',
    reviewerEmail: 'eleanor.collins@x.dummyjson.com',
    ...overrides,
  };
}

function makeApiProduct(overrides = {}) {
  return {
    id: 1,
    title: 'Essence Mascara Lash Princess',
    description: 'A popular mascara.',
    category: 'beauty',
    price: 9.99,
    discountPercentage: 10.48,
    rating: 2.56,
    stock: 99,
    tags: ['beauty', 'mascara'],
    brand: 'Essence',
    sku: 'BEA-ESS-ESS-001',
    weight: 4,
    dimensions: { width: 15.14, height: 13.08, depth: 22.99 },
    warrantyInformation: '1 week warranty',
    shippingInformation: 'Ships in 3-5 business days',
    availabilityStatus: 'In Stock',
    reviews: [makeApiReview()],
    returnPolicy: 'No return policy',
    minimumOrderQuantity: 48,
    meta: { barcode: '5784719087687', qrCode: 'https://cdn.dummyjson.com/qr.png' },
    images: ['https://cdn.dummyjson.com/product-images/1/1.webp'],
    thumbnail: 'https://cdn.dummyjson.com/product-images/1/thumbnail.webp',
    ...overrides,
  };
}

function makeApiPage(products, overrides = {}) {
  return {
    products,
    total: 194,
    skip: 0,
    limit: products.length,
    ...overrides,
  };
}

function idsOf(page) {
  return page.products.map((product) => product.id);
}

let warnSpy;

beforeEach(() => {
  warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  warnSpy.mockRestore();
});

// ---------------------------------------------------------------------------
// Page envelope (shared by Phase 1 and Phase 2)
// ---------------------------------------------------------------------------

describe.each([
  ['mapSummaryPage', mapSummaryPage],
  ['mapEnrichmentPage', mapEnrichmentPage],
])('%s page envelope', (_name, mapPage) => {
  const validProducts = [makeApiSummary()];

  it.each([
    ['products missing', { products: undefined }],
    ['products not an array', { products: 'abc' }],
    ['more products than PAGE_SIZE', { products: Array.from({ length: 17 }, (_, i) => makeApiSummary({ id: i + 1 })) }],
    ['total missing', { total: undefined }],
    ['total negative', { total: -1 }],
    ['skip not an integer', { skip: 1.5 }],
    ['limit negative', { limit: -1 }],
    ['limit above PAGE_SIZE', { limit: 17 }],
  ])('rejects the whole response when %s', (_case, overrides) => {
    const data = makeApiPage(validProducts, overrides);

    expect(() => mapPage(data, 0)).toThrow(ZodError);
  });

  it('rejects a non-object response', () => {
    expect(() => mapPage(null, 0)).toThrow(ZodError);
  });

  it('rejects a response whose skip does not match the requested offset', () => {
    const data = makeApiPage(validProducts, { skip: 0 });

    let error;
    try {
      mapPage(data, 32);
    } catch (caught) {
      error = caught;
    }

    expect(error).toBeInstanceOf(ZodError);
    expect(error.issues[0].path).toEqual(['skip']);
  });

  it('accepts a limit that differs from the number of products', () => {
    const data = makeApiPage(validProducts, { limit: 16 });

    expect(mapPage(data, 0)).toMatchObject({ limit: 16 });
  });

  it.each([
    ['the catalogue is empty', { total: 0 }, 0],
    ['skip is past the end', { total: 20, skip: 32 }, 32],
    ['the last page has more products than remain', { total: 33, skip: 32 }, 32],
  ])('rejects products that exceed what remains after skip when %s', (_case, overrides, expectedSkip) => {
    const products = [makeApiSummary({ id: 1 }), makeApiSummary({ id: 2 })];
    const data = makeApiPage(products, overrides);

    expect(() => mapPage(data, expectedSkip)).toThrow(ZodError);
  });

  it('accepts a partial page with fewer products than remain', () => {
    const data = makeApiPage(validProducts, { total: 194, skip: 32 });

    expect(mapPage(data, 32).products).toHaveLength(1);
  });

  it('accepts a matching skip', () => {
    const data = makeApiPage(validProducts, { skip: 32 });

    expect(mapPage(data, 32).skip).toBe(32);
  });

  it('accepts an empty out-of-range page with limit 0 without warning', () => {
    const data = makeApiPage([], { skip: 1008, limit: 0 });

    expect(mapPage(data, 1008)).toEqual({ products: [], total: 194, skip: 1008, limit: 0 });
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('accepts exactly PAGE_SIZE products', () => {
    const products = Array.from({ length: 16 }, (_, i) => makeApiSummary({ id: i + 1 }));

    expect(mapPage(makeApiPage(products), 0).products).toHaveLength(16);
  });
});

// ---------------------------------------------------------------------------
// Phase 1 — summaries
// ---------------------------------------------------------------------------

describe('mapSummaryPage', () => {
  it('maps valid products to the summary model, dropping unused fields', () => {
    const data = makeApiPage([makeApiSummary({ description: 'unused', meta: { a: 1 } })]);

    expect(mapSummaryPage(data, 0)).toEqual({
      products: [
        {
          id: 1,
          title: 'Essence Mascara Lash Princess',
          price: 9.99,
          thumbnail: 'https://cdn.dummyjson.com/product-images/1/thumbnail.webp',
        },
      ],
      total: 194,
      skip: 0,
      limit: 1,
    });
  });

  it('excludes invalid products and keeps valid ones in their original order', () => {
    const data = makeApiPage([
      makeApiSummary({ id: 1 }),
      makeApiSummary({ id: 2, title: '' }),
      makeApiSummary({ id: 3 }),
      makeApiSummary({ id: 4, price: -1 }),
      makeApiSummary({ id: 5 }),
    ]);

    const page = mapSummaryPage(data, 0);

    expect(idsOf(page)).toEqual([1, 3, 5]);
  });

  it.each([
    ['title missing', { title: undefined }],
    ['title blank', { title: '   ' }],
    ['title not a string', { title: 42 }],
    ['price missing', { price: undefined }],
    ['price negative', { price: -0.01 }],
    ['price not a number', { price: '9.99' }],
    ['id not an integer', { id: 1.5 }],
    ['id zero', { id: 0 }],
    ['id missing', { id: undefined }],
  ])('excludes a product when %s', (_case, overrides) => {
    const data = makeApiPage([makeApiSummary({ id: 1 }), makeApiSummary({ id: 2, ...overrides })]);

    expect(idsOf(mapSummaryPage(data, 0))).toEqual([1]);
  });

  it.each([
    ['http', 'http://cdn.dummyjson.com/a.webp'],
    ['javascript', 'javascript:alert(1)'],
    ['not a URL', 'not a url'],
  ])('keeps the product and drops an invalid thumbnail (%s)', (_case, thumbnail) => {
    const data = makeApiPage([makeApiSummary({ id: 1, thumbnail })]);

    const [product] = mapSummaryPage(data, 0).products;

    expect(product.id).toBe(1);
    expect('thumbnail' in product).toBe(false);
    expect(warnSpy).toHaveBeenCalledWith('[products] Phase 1 summaries: 1 rejected');
  });

  it('keeps a product without a thumbnail and does not count it as rejected', () => {
    const data = makeApiPage([makeApiSummary({ id: 1, thumbnail: undefined })]);

    const [product] = mapSummaryPage(data, 0).products;

    expect(product.id).toBe(1);
    expect('thumbnail' in product).toBe(false);
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it.each([null, 'abc', 42])('excludes a non-object product (%s)', (rawProduct) => {
    const data = makeApiPage([makeApiSummary({ id: 1 }), rawProduct]);

    expect(idsOf(mapSummaryPage(data, 0))).toEqual([1]);
  });

  it('accepts a price of 0', () => {
    const data = makeApiPage([makeApiSummary({ price: 0 })]);

    expect(mapSummaryPage(data, 0).products[0].price).toBe(0);
  });

  it('throws when a non-empty response has no valid products', () => {
    const data = makeApiPage([
      makeApiSummary({ id: 1, title: '' }),
      makeApiSummary({ id: 2, price: -1 }),
      null,
    ]);

    let error;
    try {
      mapSummaryPage(data, 0);
    } catch (caught) {
      error = caught;
    }

    expect(error).toBeInstanceOf(ZodError);
    expect(error.issues[0].path).toEqual(['products']);
  });

  it('removes duplicates, keeping the first occurrence and order', () => {
    const data = makeApiPage([
      makeApiSummary({ id: 1, title: 'First 1' }),
      makeApiSummary({ id: 2, title: 'First 2' }),
      makeApiSummary({ id: 1, title: 'Second 1' }),
      makeApiSummary({ id: 3, title: 'First 3' }),
      makeApiSummary({ id: 2, title: 'Second 2' }),
    ]);

    const page = mapSummaryPage(data, 0);

    expect(page.products.map((product) => product.title)).toEqual(['First 1', 'First 2', 'First 3']);
  });

  it('keeps the first valid occurrence when an earlier duplicate is invalid', () => {
    const data = makeApiPage([
      makeApiSummary({ id: 3, title: '' }),
      makeApiSummary({ id: 3, title: 'Valid 3' }),
    ]);

    const page = mapSummaryPage(data, 0);

    expect(page.products).toHaveLength(1);
    expect(page.products[0].title).toBe('Valid 3');
  });

  it('preserves the original pagination metadata after exclusion and dedupe', () => {
    const data = makeApiPage(
      [makeApiSummary({ id: 1 }), makeApiSummary({ id: 1 }), makeApiSummary({ id: 2, title: '' })],
      { total: 194, skip: 16, limit: 3 },
    );

    const page = mapSummaryPage(data, 16);

    expect(page.products).toHaveLength(1);
    expect(page.total).toBe(194);
    expect(page.skip).toBe(16);
    expect(page.limit).toBe(3);
  });
});

// ---------------------------------------------------------------------------
// Phase 2 — enrichment
// ---------------------------------------------------------------------------

describe('mapEnrichmentPage', () => {
  it('maps full products to enrichment fields only', () => {
    const data = makeApiPage([makeApiProduct()]);

    expect(mapEnrichmentPage(data, 0).products).toEqual([
      { id: 1, rating: 2.56, stock: 99, brand: 'Essence' },
    ]);
  });

  it('keeps an item without brand and does not report the absent field', () => {
    const data = makeApiPage([makeApiProduct({ brand: undefined })]);

    const item = mapEnrichmentPage(data, 0).products[0];

    expect(item).toEqual({ id: 1, rating: 2.56, stock: 99 });
    expect('brand' in item).toBe(false);
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('keeps an item with a valid id and no valid optional fields', () => {
    const data = makeApiPage([
      makeApiProduct({ rating: undefined, stock: undefined, brand: undefined }),
      makeApiProduct({ id: 2, rating: 9, stock: -1, brand: '' }),
    ]);

    expect(mapEnrichmentPage(data, 0).products).toEqual([{ id: 1 }, { id: 2 }]);
  });

  it('keeps stock 0 and rating 0', () => {
    const data = makeApiPage([makeApiProduct({ stock: 0, rating: 0 })]);

    const item = mapEnrichmentPage(data, 0).products[0];

    expect(item.stock).toBe(0);
    expect(item.rating).toBe(0);
  });

  it.each([
    ['rating', 7],
    ['rating', -1],
    ['rating', '4.5'],
    ['stock', -1],
    ['stock', 2.5],
    ['brand', ''],
    ['brand', 42],
    ['brand', null],
  ])('drops an invalid %s (%s) and keeps the other fields', (field, value) => {
    const data = makeApiPage([makeApiProduct({ [field]: value })]);

    const item = mapEnrichmentPage(data, 0).products[0];

    expect(field in item).toBe(false);
    expect(item.id).toBe(1);
    expect(Object.keys(item)).toHaveLength(3);
  });

  it.each([
    ['missing', undefined],
    ['zero', 0],
    ['not an integer', 1.5],
    ['a string', '1'],
  ])('excludes an item whose id is %s', (_case, id) => {
    const data = makeApiPage([makeApiProduct({ id: 1 }), makeApiProduct({ id })]);

    expect(idsOf(mapEnrichmentPage(data, 0))).toEqual([1]);
  });

  it.each([null, 'abc'])('excludes a non-object item (%s)', (rawItem) => {
    const data = makeApiPage([makeApiProduct({ id: 1 }), rawItem]);

    expect(idsOf(mapEnrichmentPage(data, 0))).toEqual([1]);
  });

  it('throws when a non-empty response has no item with a valid id', () => {
    const data = makeApiPage([makeApiProduct({ id: 0 }), makeApiProduct({ id: 'x' })]);

    expect(() => mapEnrichmentPage(data, 0)).toThrow(ZodError);
  });

  it('keeps duplicate ids in order (mergeProducts uses the first one)', () => {
    const data = makeApiPage([
      makeApiProduct({ id: 0, brand: 'Invalid id' }),
      makeApiProduct({ id: 1, brand: 'First' }),
      makeApiProduct({ id: 2 }),
      makeApiProduct({ id: 1, brand: 'Second' }),
    ]);

    const page = mapEnrichmentPage(data, 0);

    expect(idsOf(page)).toEqual([1, 2, 1]);
    expect(page.products.map((item) => item.brand)).toEqual(['First', 'Essence', 'Second']);
  });

  it('preserves the original pagination metadata', () => {
    const data = makeApiPage([makeApiProduct({ id: 1 }), makeApiProduct({ id: 1 })], {
      total: 194,
      skip: 32,
      limit: 2,
    });

    const page = mapEnrichmentPage(data, 32);

    expect(page).toMatchObject({ total: 194, skip: 32, limit: 2 });
  });
});

// ---------------------------------------------------------------------------
// Product details
// ---------------------------------------------------------------------------

describe('mapProductDetails', () => {
  it('maps the details model, dropping meta and reviewerEmail', () => {
    const product = mapProductDetails(makeApiProduct(), 1);

    expect(product).toEqual({
      id: 1,
      title: 'Essence Mascara Lash Princess',
      description: 'A popular mascara.',
      category: 'beauty',
      price: 9.99,
      discountPercentage: 10.48,
      rating: 2.56,
      stock: 99,
      tags: ['beauty', 'mascara'],
      brand: 'Essence',
      sku: 'BEA-ESS-ESS-001',
      weight: 4,
      dimensions: { width: 15.14, height: 13.08, depth: 22.99 },
      warrantyInformation: '1 week warranty',
      shippingInformation: 'Ships in 3-5 business days',
      availabilityStatus: 'In Stock',
      reviews: [
        {
          rating: 4,
          comment: 'Very satisfied!',
          date: '2025-04-30T09:41:02.053Z',
          reviewerName: 'Eleanor Collins',
        },
      ],
      returnPolicy: 'No return policy',
      minimumOrderQuantity: 48,
      images: ['https://cdn.dummyjson.com/product-images/1/1.webp'],
      thumbnail: 'https://cdn.dummyjson.com/product-images/1/thumbnail.webp',
    });
    expect('meta' in product).toBe(false);
  });

  it('keeps only the allowed keys on each review', () => {
    const product = mapProductDetails(
      makeApiProduct({ reviews: [makeApiReview({ internalNote: 'x' })] }),
      1,
    );

    expect(Object.keys(product.reviews[0]).sort()).toEqual([
      'comment',
      'date',
      'rating',
      'reviewerName',
    ]);
    expect(product.reviews[0].reviewerEmail).toBeUndefined();
  });

  it('drops unknown keys inside dimensions', () => {
    const product = mapProductDetails(
      makeApiProduct({ dimensions: { width: 1, height: 2, depth: 3, unit: 'cm' } }),
      1,
    );

    expect(product.dimensions).toEqual({ width: 1, height: 2, depth: 3 });
  });

  it('accepts a product with only id, title and price', () => {
    const product = mapProductDetails({ id: 5, title: 'Minimal', price: 1 }, 5);

    expect(product).toEqual({ id: 5, title: 'Minimal', price: 1 });
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it.each([
    ['title missing', { title: undefined }],
    ['title blank', { title: ' ' }],
    ['price missing', { price: undefined }],
    ['price negative', { price: -1 }],
    ['id missing', { id: undefined }],
  ])('rejects the whole response when %s', (_case, overrides) => {
    expect(() => mapProductDetails(makeApiProduct(overrides), 1)).toThrow(ZodError);
  });

  it('rejects a non-object response', () => {
    expect(() => mapProductDetails(null, 1)).toThrow(ZodError);
  });

  it('rejects a response whose id does not match the requested id', () => {
    let error;
    try {
      mapProductDetails(makeApiProduct({ id: 6 }), 5);
    } catch (caught) {
      error = caught;
    }

    expect(error).toBeInstanceOf(ZodError);
    expect(error.issues[0].path).toEqual(['id']);
  });

  it.each([
    ['discountPercentage', 101],
    ['discountPercentage', -1],
    ['rating', 5.1],
    ['stock', -1],
    ['minimumOrderQuantity', 0],
    ['minimumOrderQuantity', 1.5],
    ['weight', 0],
    ['dimensions', { width: -1, height: 2, depth: 3 }],
    ['dimensions', { width: 1, height: 2 }],
    ['tags', ['beauty', '']],
    ['tags', 'beauty'],
    ['images', ['https://cdn.dummyjson.com/1.webp', 'http://cdn.dummyjson.com/2.webp']],
    ['thumbnail', 'javascript:alert(1)'],
    ['description', ''],
    ['availabilityStatus', 42],
  ])('drops an invalid %s and keeps the other fields', (field, value) => {
    const product = mapProductDetails(makeApiProduct({ [field]: value }), 1);

    expect(field in product).toBe(false);
    expect(product.title).toBe('Essence Mascara Lash Princess');
    expect(product.brand).toBe('Essence');
    expect(product.reviews).toHaveLength(1);
  });

  it('drops invalid reviews and keeps valid ones in order', () => {
    const product = mapProductDetails(
      makeApiProduct({
        reviews: [
          makeApiReview({ comment: 'Keep 1' }),
          makeApiReview({ rating: 6 }),
          makeApiReview({ date: 'yesterday' }),
          makeApiReview({ rating: 4.5 }),
          null,
          makeApiReview({ comment: 'Keep 2' }),
        ],
      }),
      1,
    );

    expect(product.reviews.map((review) => review.comment)).toEqual(['Keep 1', 'Keep 2']);
  });

  it('drops reviews with no rating and no comment', () => {
    const product = mapProductDetails(
      makeApiProduct({
        reviews: [
          { reviewerName: 'Only a name', date: '2025-04-30T09:41:02.053Z' },
          {},
          makeApiReview({ rating: undefined, comment: 'Comment only' }),
          makeApiReview({ rating: 5, comment: undefined }),
        ],
      }),
      1,
    );

    expect(product.reviews).toEqual([
      { comment: 'Comment only', date: '2025-04-30T09:41:02.053Z', reviewerName: 'Eleanor Collins' },
      { rating: 5, date: '2025-04-30T09:41:02.053Z', reviewerName: 'Eleanor Collins' },
    ]);
  });

  it('returns an empty reviews list when every review is invalid', () => {
    const product = mapProductDetails(makeApiProduct({ reviews: [{}, { rating: 9 }] }), 1);

    expect(product.reviews).toEqual([]);
  });

  it('drops reviews when the field is not an array', () => {
    const product = mapProductDetails(makeApiProduct({ reviews: 'not reviews' }), 1);

    expect('reviews' in product).toBe(false);
    expect(warnSpy).toHaveBeenCalledWith('[products] Product details: 1 rejected');
  });
});

// ---------------------------------------------------------------------------
// Diagnostics
// ---------------------------------------------------------------------------

describe('diagnostics', () => {
  const SENTINEL = 'SENTINEL_RAW_VALUE';

  it('reports rejected Phase 1 products as one coarse warning', () => {
    const data = makeApiPage([
      makeApiSummary({ id: 1 }),
      makeApiSummary({ id: 2, title: '' }),
      makeApiSummary({ id: 3, price: -1 }),
    ]);

    mapSummaryPage(data, 0);

    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls[0]).toEqual(['[products] Phase 1 summaries: 2 rejected']);
  });

  it('warns per invalid enrichment field and counts invalid ids and fields, not missing ones', () => {
    const data = makeApiPage([
      makeApiProduct({ id: 1, brand: '' }),
      makeApiProduct({ id: 0 }),
      makeApiProduct({ id: 3, brand: undefined, rating: undefined, stock: undefined }),
    ]);

    mapEnrichmentPage(data, 0);

    expect(warnSpy.mock.calls).toEqual([
      ['[products] Invalid optional field', { productId: 1, field: 'brand' }],
      ['[products] Phase 2 enrichment: 2 rejected'],
    ]);
  });

  it('warns per invalid details field and counts discarded fields and reviews, not missing ones', () => {
    const product = makeApiProduct({
      weight: 0,
      sku: undefined,
      reviews: [makeApiReview(), makeApiReview({ rating: 9 })],
    });

    mapProductDetails(product, 1);

    expect(warnSpy.mock.calls).toEqual([
      ['[products] Invalid optional field', { productId: 1, field: 'weight' }],
      ['[products] Product details: 2 rejected'],
    ]);
  });

  it('reports before throwing when no products are valid', () => {
    const data = makeApiPage([makeApiSummary({ title: '' })]);

    expect(() => mapSummaryPage(data, 0)).toThrow(ZodError);
    expect(warnSpy).toHaveBeenCalledTimes(1);
  });

  it('never includes raw API values or API-supplied key names in the warning', () => {
    const unknownKey = { [SENTINEL]: SENTINEL };

    mapSummaryPage(
      makeApiPage([
        makeApiSummary({ id: 1 }),
        makeApiSummary({ id: 2, thumbnail: `http://${SENTINEL}.com`, ...unknownKey }),
        makeApiSummary({ id: 3, price: SENTINEL }),
        makeApiSummary({ id: SENTINEL }),
        SENTINEL,
      ]),
      0,
    );
    mapEnrichmentPage(
      makeApiPage([
        makeApiProduct({ id: 1, brand: 42, rating: SENTINEL, ...unknownKey }),
        makeApiProduct({ id: SENTINEL }),
      ]),
      0,
    );
    mapProductDetails(
      makeApiProduct({
        ...unknownKey,
        tags: [SENTINEL, 42],
        dimensions: { width: SENTINEL, height: 1, depth: 1, ...unknownKey },
        reviews: [makeApiReview({ rating: SENTINEL, reviewerEmail: SENTINEL, ...unknownKey })],
      }),
      1,
    );

    // 3 summary warnings plus 5 per-field warnings (thumbnail, brand, rating,
    // tags, dimensions). Every argument of every call is checked.
    expect(warnSpy).toHaveBeenCalledTimes(8);
    for (const args of warnSpy.mock.calls) {
      expect(JSON.stringify(args)).not.toContain(SENTINEL);
    }
  });

  it('does not warn when nothing is rejected', () => {
    mapSummaryPage(makeApiPage([makeApiSummary()]), 0);
    mapEnrichmentPage(makeApiPage([makeApiProduct()]), 0);
    mapProductDetails(makeApiProduct(), 1);

    expect(warnSpy).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// dedupeById
// ---------------------------------------------------------------------------

describe('dedupeById', () => {
  it('returns an empty list for an empty input', () => {
    expect(dedupeById([])).toEqual([]);
  });

  it('returns the same products when there are no duplicates', () => {
    const products = [{ id: 3 }, { id: 1 }, { id: 2 }];

    expect(dedupeById(products)).toEqual([{ id: 3 }, { id: 1 }, { id: 2 }]);
  });

  it('keeps the first occurrence of each id in the original order', () => {
    const products = [
      { id: 1, n: 'a' },
      { id: 2, n: 'b' },
      { id: 1, n: 'c' },
      { id: 3, n: 'd' },
      { id: 2, n: 'e' },
    ];

    expect(dedupeById(products)).toEqual([
      { id: 1, n: 'a' },
      { id: 2, n: 'b' },
      { id: 3, n: 'd' },
    ]);
  });
});
