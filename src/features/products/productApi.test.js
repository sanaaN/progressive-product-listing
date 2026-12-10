import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ZodError } from 'zod';
import { HttpError } from '../../api/fetchClient.js';
import {
  fetchProduct,
  fetchProductEnrichment,
  fetchProductSummaries,
  getOffset,
} from './productApi.js';
import { PAGE_SIZE } from './productSchema.js';

const BASE_URL = 'https://dummyjson.com';

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), { status });
}

function makeApiSummary(id) {
  return {
    id,
    title: `Product ${id}`,
    price: 10,
    thumbnail: `https://cdn.dummyjson.com/product-images/${id}/thumbnail.webp`,
  };
}

function makeApiProduct(id) {
  return {
    ...makeApiSummary(id),
    rating: 4.5,
    stock: 10,
    brand: 'Brand',
    description: 'Description',
    reviews: [{ rating: 5, comment: 'Great', reviewerEmail: 'someone@example.com' }],
    meta: { barcode: '123' },
  };
}

function makeApiPage(products, skip) {
  return { products, total: 194, skip, limit: products.length };
}

let fetchMock;

beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const INVALID_PAGES = [0, -1, 1.5, '2', NaN, Infinity, null, undefined, Number.MAX_SAFE_INTEGER];
const INVALID_IDS = [0, -5, 2.5, '5', NaN, null, undefined];

describe('getOffset', () => {
  it('calculates the offset from a 1-based page number', () => {
    expect(PAGE_SIZE).toBe(16);
    expect(getOffset(1)).toBe(0);
    expect(getOffset(2)).toBe(16);
    expect(getOffset(3)).toBe(32);
  });
});

describe('fetchProductSummaries', () => {
  it('requests page 1 with skip 0 and the summary fields', async () => {
    fetchMock.mockResolvedValue(jsonResponse(makeApiPage([makeApiSummary(1)], 0)));

    await fetchProductSummaries(1);

    expect(fetchMock).toHaveBeenCalledWith(
      `${BASE_URL}/products?limit=16&skip=0&select=title,price,thumbnail`,
      { signal: undefined },
    );
  });

  it('requests page 3 with skip 32', async () => {
    fetchMock.mockResolvedValue(jsonResponse(makeApiPage([makeApiSummary(33)], 32)));

    await fetchProductSummaries(3);

    expect(fetchMock.mock.calls[0][0]).toBe(
      `${BASE_URL}/products?limit=16&skip=32&select=title,price,thumbnail`,
    );
  });

  it("forwards the caller's signal", async () => {
    fetchMock.mockResolvedValue(jsonResponse(makeApiPage([makeApiSummary(1)], 0)));
    const controller = new AbortController();

    await fetchProductSummaries(1, { signal: controller.signal });

    expect(fetchMock.mock.calls[0][1].signal).toBe(controller.signal);
  });

  it('returns the mapped and deduplicated page', async () => {
    const products = [makeApiSummary(1), makeApiSummary(2), makeApiSummary(1)];
    fetchMock.mockResolvedValue(jsonResponse({ products, total: 194, skip: 0, limit: 3 }));

    const page = await fetchProductSummaries(1);

    expect(page).toEqual({
      products: [makeApiSummary(1), makeApiSummary(2)],
      total: 194,
      skip: 0,
      limit: 3,
    });
  });

  it('resolves with the valid products when some are invalid', async () => {
    const invalid = { ...makeApiSummary(2), title: '' };
    fetchMock.mockResolvedValue(
      jsonResponse(makeApiPage([makeApiSummary(1), invalid, makeApiSummary(3)], 0)),
    );

    const page = await fetchProductSummaries(1);

    expect(page.products.map((product) => product.id)).toEqual([1, 3]);
  });

  it.each(INVALID_PAGES)('rejects page %s without calling fetch', async (page) => {
    await expect(fetchProductSummaries(page)).rejects.toBeInstanceOf(ZodError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects when the returned skip does not match the requested offset', async () => {
    fetchMock.mockResolvedValue(jsonResponse(makeApiPage([makeApiSummary(1)], 0)));

    await expect(fetchProductSummaries(2)).rejects.toBeInstanceOf(ZodError);
  });

  it('passes HTTP errors through', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ message: 'Server error' }, 500));

    const error = await fetchProductSummaries(1).catch((caught) => caught);

    expect(error).toBeInstanceOf(HttpError);
    expect(error.status).toBe(500);
  });

  it('passes cancellation through unchanged', async () => {
    const controller = new AbortController();
    controller.abort();
    fetchMock.mockRejectedValue(controller.signal.reason);

    const error = await fetchProductSummaries(1, { signal: controller.signal }).catch(
      (caught) => caught,
    );

    expect(error).toBe(controller.signal.reason);
    expect(error.name).toBe('AbortError');
  });
});

describe('fetchProductEnrichment', () => {
  it('requests full products for the page without a select parameter', async () => {
    fetchMock.mockResolvedValue(jsonResponse(makeApiPage([makeApiProduct(17)], 16)));

    await fetchProductEnrichment(2);

    expect(fetchMock).toHaveBeenCalledWith(`${BASE_URL}/products?limit=16&skip=16`, {
      signal: undefined,
    });
  });

  it("forwards the caller's signal", async () => {
    fetchMock.mockResolvedValue(jsonResponse(makeApiPage([makeApiProduct(1)], 0)));
    const controller = new AbortController();

    await fetchProductEnrichment(1, { signal: controller.signal });

    expect(fetchMock.mock.calls[0][1].signal).toBe(controller.signal);
  });

  it('returns enrichment fields only', async () => {
    fetchMock.mockResolvedValue(jsonResponse(makeApiPage([makeApiProduct(1)], 0)));

    const page = await fetchProductEnrichment(1);

    expect(page).toEqual({
      products: [{ id: 1, rating: 4.5, stock: 10, brand: 'Brand' }],
      total: 194,
      skip: 0,
      limit: 1,
    });
  });

  it.each(INVALID_PAGES)('rejects page %s without calling fetch', async (page) => {
    await expect(fetchProductEnrichment(page)).rejects.toBeInstanceOf(ZodError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects when the returned skip does not match the requested offset', async () => {
    fetchMock.mockResolvedValue(jsonResponse(makeApiPage([makeApiProduct(1)], 0)));

    await expect(fetchProductEnrichment(3)).rejects.toBeInstanceOf(ZodError);
  });
});

describe('fetchProduct', () => {
  it('requests the individual product endpoint', async () => {
    fetchMock.mockResolvedValue(jsonResponse(makeApiProduct(5)));

    await fetchProduct(5);

    expect(fetchMock).toHaveBeenCalledWith(`${BASE_URL}/products/5`, { signal: undefined });
  });

  it("forwards the caller's signal", async () => {
    fetchMock.mockResolvedValue(jsonResponse(makeApiProduct(5)));
    const controller = new AbortController();

    await fetchProduct(5, { signal: controller.signal });

    expect(fetchMock.mock.calls[0][1].signal).toBe(controller.signal);
  });

  it('returns the mapped product without meta or reviewer emails', async () => {
    fetchMock.mockResolvedValue(jsonResponse(makeApiProduct(5)));

    const product = await fetchProduct(5);

    expect(product).toEqual({
      ...makeApiSummary(5),
      rating: 4.5,
      stock: 10,
      brand: 'Brand',
      description: 'Description',
      reviews: [{ rating: 5, comment: 'Great' }],
    });
  });

  it.each(INVALID_IDS)('rejects id %s without calling fetch', async (id) => {
    await expect(fetchProduct(id)).rejects.toBeInstanceOf(ZodError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects when the response id does not match the requested id', async () => {
    fetchMock.mockResolvedValue(jsonResponse(makeApiProduct(6)));

    await expect(fetchProduct(5)).rejects.toBeInstanceOf(ZodError);
  });

  it('passes a 404 through as HttpError', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ message: "Product with id '99999' not found" }, 404),
    );

    const error = await fetchProduct(99999).catch((caught) => caught);

    expect(error).toBeInstanceOf(HttpError);
    expect(error.status).toBe(404);
  });
});
