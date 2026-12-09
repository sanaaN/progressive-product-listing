import { useEffect, useState } from 'react';
import { HttpError } from '../../api/fetchClient.js';
import { fetchProduct } from './productApi.js';

/**
 * Loads one product by id.
 * Status: 'loading' | 'success' | 'notFound' | 'error'.
 *
 * @param {number | null} id Validated product id, or null if the URL id is invalid.
 */
export function useProductDetails(id) {
  // Incremented by retry() to run the loading effect again for the same id.
  const [retryCount, setRetryCount] = useState(0);

  // Result of the latest finished request. `id` and `attempt` record which
  // request it belongs to.
  const [state, setState] = useState({ id: null, attempt: null, status: 'loading', product: null });

  useEffect(() => {
    if (id === null) {
      return; // invalid id: no request
    }

    const controller = new AbortController();
    loadProduct(id, retryCount, controller.signal, setState);

    // Runs when the id changes, on retry and when leaving the page.
    return () => {
      controller.abort();
    };
  }, [id, retryCount]);

  function retry() {
    setRetryCount((count) => count + 1);
  }

  if (id === null) {
    return { status: 'notFound', product: null, retry };
  }

  // No result yet for this id and attempt: the request is still loading
  // (or has not started yet, because effects run after rendering).
  if (state.id !== id || state.attempt !== retryCount) {
    return { status: 'loading', product: null, retry };
  }

  return { status: state.status, product: state.product, retry };
}

async function loadProduct(id, attempt, signal, setState) {
  try {
    const product = await fetchProduct(id, { signal });
    if (signal.aborted) {
      return;
    }
    setState({ id, attempt, status: 'success', product });
  } catch (error) {
    if (signal.aborted) {
      return; // cancelled: not an error
    }
    const isNotFound = error instanceof HttpError && error.status === 404;
    setState({ id, attempt, status: isNotFound ? 'notFound' : 'error', product: null });
  }
}
