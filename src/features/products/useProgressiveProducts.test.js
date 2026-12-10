// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchProductEnrichment, fetchProductSummaries } from './productApi.js';
import { useProgressiveProducts } from './useProgressiveProducts.js';

// Replace the API module with mock functions (hoisted above the imports).
vi.mock('./productApi.js', () => ({
  fetchProductSummaries: vi.fn(),
  fetchProductEnrichment: vi.fn(),
}));

// ---------------------------------------------------------------------------
// Test data and helpers
// ---------------------------------------------------------------------------

function makeProduct(id) {
  return { id, title: `Product ${id}`, price: 10, thumbnail: `https://cdn.dummyjson.com/${id}.webp` };
}

function summaryPage(ids, total = 40) {
  return { products: ids.map(makeProduct), total, skip: 0, limit: ids.length };
}

function enrichmentPage(items) {
  return { products: items, total: 40, skip: 0, limit: items.length };
}

/**
 * Makes each call of `mockFn` return a promise that the test settles by hand.
 * Returns the list of calls: { page, signal, resolve, reject }.
 *
 * - rejectOnAbort: true  → behaves like real fetch (rejects when aborted).
 * - rejectOnAbort: false → ignores the abort, so the test can simulate a
 *   response that arrives late despite cancellation.
 */
function controlCalls(mockFn, { rejectOnAbort }) {
  const calls = [];
  mockFn.mockImplementation((page, { signal }) => {
    return new Promise((resolve, reject) => {
      calls.push({ page, signal, resolve, reject });
      if (rejectOnAbort) {
        signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      }
    });
  });
  return calls;
}

// Settles a mocked request and lets React apply the resulting state updates.
async function settle(callback) {
  await act(async () => {
    callback();
  });
}

function renderProducts(page) {
  return renderHook(({ page: currentPage }) => useProgressiveProducts(currentPage), {
    initialProps: { page },
  });
}

let summaries;
let enrichments;

beforeEach(() => {
  summaries = controlCalls(fetchProductSummaries, { rejectOnAbort: true });
  enrichments = controlCalls(fetchProductEnrichment, { rejectOnAbort: true });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

// ---------------------------------------------------------------------------
// Two-phase loading
// ---------------------------------------------------------------------------

describe('two-phase loading', () => {
  it('reports loading on the first render', () => {
    const { result } = renderProducts(1);

    expect(result.current.summaryStatus).toBe('loading');
    expect(result.current.products).toEqual([]);
    expect(result.current.total).toBeNull();
    expect(summaries).toHaveLength(1);
    expect(summaries[0].page).toBe(1);
  });

  it('shows Phase 1 products while Phase 2 is loading, then merges Phase 2', async () => {
    const { result } = renderProducts(1);

    await settle(() => summaries[0].resolve(summaryPage([1, 2])));

    expect(result.current.products).toEqual([makeProduct(1), makeProduct(2)]);
    expect(result.current.total).toBe(40);
    expect(result.current.summaryStatus).toBe('success');
    expect(result.current.enrichmentStatus).toBe('loading');
    expect(enrichments).toHaveLength(1);
    expect(enrichments[0].page).toBe(1);

    await settle(() => enrichments[0].resolve(enrichmentPage([{ id: 2, brand: 'Oak', stock: 0 }])));

    expect(result.current.enrichmentStatus).toBe('success');
    expect(result.current.products).toEqual([
      makeProduct(1),
      { ...makeProduct(2), brand: 'Oak', stock: 0 },
    ]);
  });

  it('uses the same signal for both phases of one operation', async () => {
    renderProducts(1);

    await settle(() => summaries[0].resolve(summaryPage([1])));

    expect(enrichments[0].signal).toBe(summaries[0].signal);
  });
});

// ---------------------------------------------------------------------------
// Independent phase failures
// ---------------------------------------------------------------------------

describe('phase failures', () => {
  it('shows a Phase 1 error and does not start Phase 2', async () => {
    const error = new Error('Network down');
    const { result } = renderProducts(1);

    await settle(() => summaries[0].reject(error));

    expect(result.current.summaryStatus).toBe('error');
    expect(result.current.enrichmentStatus).toBe('idle');
    expect(fetchProductEnrichment).not.toHaveBeenCalled();
  });

  it('does not start Phase 2 when the page has no products', async () => {
    const { result } = renderProducts(2);

    await settle(() => summaries[0].resolve(summaryPage([], 194)));

    expect(result.current.summaryStatus).toBe('success');
    expect(result.current.products).toEqual([]);
    expect(result.current.total).toBe(194);
    expect(result.current.enrichmentStatus).toBe('idle');
    expect(fetchProductEnrichment).not.toHaveBeenCalled();
  });

  it('does not start Phase 2 for a page past the end of the total', async () => {
    const { result } = renderProducts(20);

    // Products are returned on purpose: the rule uses the page and total.
    await settle(() => summaries[0].resolve(summaryPage([1, 2], 194)));

    expect(result.current.summaryStatus).toBe('success');
    expect(result.current.enrichmentStatus).toBe('idle');
    expect(fetchProductEnrichment).not.toHaveBeenCalled();
  });

  it('keeps the Phase 1 products when Phase 2 fails', async () => {
    const error = new Error('Timeout');
    const { result } = renderProducts(1);

    await settle(() => summaries[0].resolve(summaryPage([1, 2])));
    await settle(() => enrichments[0].reject(error));

    expect(result.current.products).toEqual([makeProduct(1), makeProduct(2)]);
    expect(result.current.summaryStatus).toBe('success');
    expect(result.current.enrichmentStatus).toBe('error');
  });
});

// ---------------------------------------------------------------------------
// Cancellation (mocks reject when aborted, like real fetch)
// ---------------------------------------------------------------------------

describe('cancellation', () => {
  it('aborts Phase 1 of the previous page and shows no error', async () => {
    const { result, rerender } = renderProducts(1);

    rerender({ page: 2 });
    await settle(() => {});

    expect(summaries[0].signal.aborted).toBe(true);
    expect(summaries[1].page).toBe(2);
    expect(summaries[1].signal.aborted).toBe(false);
    expect(result.current.summaryStatus).toBe('loading');
  });

  it('aborts Phase 2 of the previous page and shows no error', async () => {
    const { result, rerender } = renderProducts(1);
    await settle(() => summaries[0].resolve(summaryPage([1])));

    rerender({ page: 2 });
    await settle(() => {});

    expect(enrichments[0].signal.aborted).toBe(true);
    expect(result.current.enrichmentStatus).toBe('idle');
  });

  it('aborts the active request on unmount', () => {
    const { unmount } = renderProducts(1);

    unmount();

    expect(summaries[0].signal.aborted).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Stale responses (mocks ignore the abort, so responses arrive late)
// ---------------------------------------------------------------------------

describe('stale responses', () => {
  beforeEach(() => {
    summaries = controlCalls(fetchProductSummaries, { rejectOnAbort: false });
    enrichments = controlCalls(fetchProductEnrichment, { rejectOnAbort: false });
  });

  it('Phase 1: 1 -> 2 -> 1 shows only the latest page 1 response', async () => {
    const { result, rerender } = renderProducts(1);
    rerender({ page: 2 });
    rerender({ page: 1 });
    expect(summaries.map((call) => call.page)).toEqual([1, 2, 1]);

    // Worst order: the latest request answers first, the oldest last.
    await settle(() => summaries[2].resolve(summaryPage([10, 11])));
    await settle(() => summaries[1].resolve(summaryPage([20, 21])));
    await settle(() => summaries[0].resolve(summaryPage([30, 31])));

    expect(result.current.products).toEqual([makeProduct(10), makeProduct(11)]);
    expect(enrichments).toHaveLength(1);
    expect(enrichments[0].signal).toBe(summaries[2].signal);
  });

  it('Phase 1: ignores a late error from the previous page', async () => {
    const { result, rerender } = renderProducts(1);
    rerender({ page: 2 });

    await settle(() => summaries[1].resolve(summaryPage([20])));
    await settle(() => summaries[0].reject(new Error('Old error')));

    expect(result.current.summaryStatus).toBe('success');
    expect(result.current.products).toEqual([makeProduct(20)]);
  });

  it('Phase 2: ignores a late enrichment response from the previous page', async () => {
    const { result, rerender } = renderProducts(1);
    await settle(() => summaries[0].resolve(summaryPage([1, 2])));

    rerender({ page: 2 });
    await settle(() => summaries[1].resolve(summaryPage([1, 3])));
    await settle(() => enrichments[0].resolve(enrichmentPage([{ id: 1, brand: 'From page 1' }])));

    expect(result.current.products).toEqual([makeProduct(1), makeProduct(3)]);
    expect(result.current.enrichmentStatus).toBe('loading');

    await settle(() => enrichments[1].resolve(enrichmentPage([{ id: 1, brand: 'From page 2' }])));

    expect(result.current.products[0].brand).toBe('From page 2');
  });

  it('Phase 2: ignores a late enrichment error from the previous page', async () => {
    const { result, rerender } = renderProducts(1);
    await settle(() => summaries[0].resolve(summaryPage([1])));

    rerender({ page: 2 });
    await settle(() => summaries[1].resolve(summaryPage([2])));
    await settle(() => enrichments[0].reject(new Error('Old error')));

    expect(result.current.enrichmentStatus).toBe('loading');
  });

  it('never returns products from another page, even before the effect runs', async () => {
    const renders = [];
    const { rerender } = renderHook(
      ({ page }) => {
        const value = useProgressiveProducts(page);
        renders.push({ page, products: value.products, status: value.summaryStatus });
        return value;
      },
      { initialProps: { page: 1 } },
    );
    await settle(() => summaries[0].resolve(summaryPage([1, 2])));

    rerender({ page: 2 });

    const page2Renders = renders.filter((render) => render.page === 2);
    expect(page2Renders.length).toBeGreaterThan(0);
    for (const render of page2Renders) {
      expect(render.products).toEqual([]);
      expect(render.status).toBe('loading');
    }
  });
});

// ---------------------------------------------------------------------------
// Retry
// ---------------------------------------------------------------------------

describe('retry', () => {
  it('restarts both phases after a Phase 1 failure', async () => {
    const { result } = renderProducts(1);
    await settle(() => summaries[0].reject(new Error('Network down')));

    await settle(() => result.current.retry());

    expect(summaries).toHaveLength(2);
    expect(summaries[1].page).toBe(1);
    expect(result.current.summaryStatus).toBe('loading');

    await settle(() => summaries[1].resolve(summaryPage([1])));
    await settle(() => enrichments[0].resolve(enrichmentPage([{ id: 1, brand: 'A' }])));

    expect(result.current.summaryStatus).toBe('success');
    expect(result.current.products).toEqual([{ ...makeProduct(1), brand: 'A' }]);
  });

  it('restarts both phases after a Phase 2 failure', async () => {
    const { result } = renderProducts(1);
    await settle(() => summaries[0].resolve(summaryPage([1])));
    await settle(() => enrichments[0].reject(new Error('Timeout')));

    await settle(() => result.current.retry());

    expect(summaries).toHaveLength(2);
    expect(result.current.summaryStatus).toBe('loading');
    expect(result.current.enrichmentStatus).toBe('idle');
  });

  it('prevents the previous request from updating the state', async () => {
    summaries = controlCalls(fetchProductSummaries, { rejectOnAbort: false });
    const { result } = renderProducts(1);

    await settle(() => result.current.retry());
    expect(summaries[0].signal.aborted).toBe(true);

    await settle(() => summaries[1].resolve(summaryPage([2])));
    await settle(() => summaries[0].resolve(summaryPage([1])));

    expect(result.current.products).toEqual([makeProduct(2)]);
  });
});
