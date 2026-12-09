import { mergeProducts } from './mergeProducts.js';

/**
 * State of the two-phase product loading.
 * Status values: 'idle' | 'loading' | 'success' | 'error'.
 */
export const initialState = {
  requestId: 0, // version of the loading operation allowed to update this state
  page: null, // page the current state belongs to
  products: [],
  total: null, // last known total (kept while another page loads)
  summaryStatus: 'idle',
  summaryError: null,
  enrichmentStatus: 'idle',
  enrichmentError: null,
};

/**
 * Pure reducer: returns the next state for an action.
 *
 * Every action carries the requestId of the operation that produced it.
 * `summaryStarted` begins a new operation. Every other action is ignored
 * unless it belongs to the current operation, so outdated responses and
 * errors can never update the state.
 */
export function progressiveProductsReducer(state, action) {
  if (action.type === 'summaryStarted') {
    return {
      ...state,
      requestId: action.requestId,
      page: action.page,
      products: [],
      summaryStatus: 'loading',
      summaryError: null,
      enrichmentStatus: 'idle',
      enrichmentError: null,
    };
  }

  if (action.requestId !== state.requestId) {
    return state;
  }

  switch (action.type) {
    case 'summarySucceeded':
      return {
        ...state,
        products: action.products,
        total: action.total,
        summaryStatus: 'success',
      };

    case 'summaryFailed':
      return {
        ...state,
        summaryStatus: 'error',
        summaryError: action.error,
      };

    case 'enrichmentStarted':
      return {
        ...state,
        enrichmentStatus: 'loading',
      };

    case 'enrichmentSucceeded':
      return {
        ...state,
        products: mergeProducts(state.products, action.items),
        enrichmentStatus: 'success',
      };

    case 'enrichmentFailed':
      return {
        ...state,
        enrichmentStatus: 'error',
        enrichmentError: action.error,
      };

    default:
      throw new Error(`Unknown action type: ${action.type}`);
  }
}
