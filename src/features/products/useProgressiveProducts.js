import { useEffect, useReducer, useRef, useState } from 'react';
import { fetchProductEnrichment, fetchProductSummaries } from './productApi.js';
import { PAGE_SIZE } from './productSchema.js';
import { initialState, progressiveProductsReducer } from './progressiveProductsReducer.js';

/**
 * Loads one page of products in two phases and keeps a separate status for
 * each phase. Cancelled and outdated requests never update the state.
 *
 * @param {number} page Page number (1-based).
 */
export function useProgressiveProducts(page) {
  const [state, dispatch] = useReducer(progressiveProductsReducer, initialState);

  // Incremented by retry() to run the loading effect again for the same page.
  const [retryCount, setRetryCount] = useState(0);

  // Version of the latest loading operation. A ref keeps the value between
  // renders without causing a re-render when it changes.
  const requestIdRef = useRef(0);

  useEffect(() => {
    requestIdRef.current += 1;
    const requestId = requestIdRef.current;
    const controller = new AbortController();

    loadPage(page, requestId, controller.signal, dispatch);

    // Runs before the next load (page change or retry) and on unmount.
    return () => {
      controller.abort();
    };
  }, [page, retryCount]);

  function retry() {
    setRetryCount((count) => count + 1);
  }

  // Effects run after rendering. Until the effect has started loading the
  // requested page, the state still belongs to the previous page.
  const isCurrentPage = state.page === page;

  return {
    products: isCurrentPage ? state.products : [],
    total: state.total,
    summaryStatus: isCurrentPage ? state.summaryStatus : 'loading',
    enrichmentStatus: isCurrentPage ? state.enrichmentStatus : 'idle',
    retry,
  };
}

/**
 * Phase 1, then Phase 2 if the page is within the total and has products.
 * After each request, a cancelled operation stops without dispatching.
 */
async function loadPage(page, requestId, signal, dispatch) {
  dispatch({ type: 'summaryStarted', requestId, page });

  let summary;
  try {
    summary = await fetchProductSummaries(page, { signal });
  } catch {
    if (!signal.aborted) {
      dispatch({ type: 'summaryFailed', requestId });
    }
    return;
  }
  if (signal.aborted) {
    return;
  }

  dispatch({
    type: 'summarySucceeded',
    requestId,
    products: summary.products,
    total: summary.total,
  });

  // No enrichment for a page past the end of the catalogue or without products.
  const isOutOfRange = page > Math.ceil(summary.total / PAGE_SIZE);
  if (isOutOfRange || summary.products.length === 0) {
    return;
  }

  dispatch({ type: 'enrichmentStarted', requestId });

  let enrichment;
  try {
    enrichment = await fetchProductEnrichment(page, { signal });
  } catch {
    if (!signal.aborted) {
      dispatch({ type: 'enrichmentFailed', requestId });
    }
    return;
  }
  if (signal.aborted) {
    return;
  }

  dispatch({ type: 'enrichmentSucceeded', requestId, items: enrichment.products });
}
