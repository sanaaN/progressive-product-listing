import { describe, expect, it } from 'vitest';
import { initialState, progressiveProductsReducer as reducer } from './progressiveProductsReducer.js';

const PRODUCTS = [
  { id: 1, title: 'Lamp', price: 20, thumbnail: 'https://cdn.dummyjson.com/1.webp' },
  { id: 2, title: 'Desk', price: 120, thumbnail: 'https://cdn.dummyjson.com/2.webp' },
];

// Runs a list of actions through the reducer, like a sequence of dispatches.
function reduce(actions, state = initialState) {
  let current = state;
  for (const action of actions) {
    current = reducer(current, action);
  }
  return current;
}

const started = (requestId, page = 1) => ({ type: 'summaryStarted', requestId, page });
const summaryOk = (requestId) => ({ type: 'summarySucceeded', requestId, products: PRODUCTS, total: 194 });

describe('progressiveProductsReducer', () => {
  describe('Phase 1', () => {
    it('summaryStarted starts a new operation for the page', () => {
      const state = reducer(initialState, started(1, 3));

      expect(state).toEqual({
        ...initialState,
        requestId: 1,
        page: 3,
        summaryStatus: 'loading',
      });
    });

    it('summarySucceeded stores products and total', () => {
      const state = reduce([started(1), summaryOk(1)]);

      expect(state.products).toEqual(PRODUCTS);
      expect(state.total).toBe(194);
      expect(state.summaryStatus).toBe('success');
      expect(state.enrichmentStatus).toBe('idle');
    });

    it('summaryFailed stores the error', () => {
      const error = new Error('Network down');
      const state = reduce([started(1), { type: 'summaryFailed', requestId: 1, error }]);

      expect(state.summaryStatus).toBe('error');
      expect(state.summaryError).toBe(error);
      expect(state.products).toEqual([]);
    });

    it('summaryStarted clears the previous page but keeps the last known total', () => {
      const previous = reduce([
        started(1, 1),
        summaryOk(1),
        { type: 'enrichmentStarted', requestId: 1 },
        { type: 'enrichmentFailed', requestId: 1, error: new Error('x') },
      ]);

      const state = reducer(previous, started(2, 2));

      expect(state).toEqual({
        ...initialState,
        requestId: 2,
        page: 2,
        total: 194,
        summaryStatus: 'loading',
      });
    });
  });

  describe('Phase 2', () => {
    it('enrichmentStarted marks enrichment as loading and keeps products', () => {
      const state = reduce([started(1), summaryOk(1), { type: 'enrichmentStarted', requestId: 1 }]);

      expect(state.enrichmentStatus).toBe('loading');
      expect(state.products).toEqual(PRODUCTS);
      expect(state.summaryStatus).toBe('success');
    });

    it('enrichmentSucceeded merges enrichment into the products', () => {
      const state = reduce([
        started(1),
        summaryOk(1),
        { type: 'enrichmentStarted', requestId: 1 },
        { type: 'enrichmentSucceeded', requestId: 1, items: [{ id: 2, brand: 'Oak', stock: 0 }] },
      ]);

      expect(state.enrichmentStatus).toBe('success');
      expect(state.products).toEqual([PRODUCTS[0], { ...PRODUCTS[1], brand: 'Oak', stock: 0 }]);
    });

    it('enrichmentFailed stores the error and keeps the products and Phase 1 status', () => {
      const error = new Error('Timeout');
      const state = reduce([
        started(1),
        summaryOk(1),
        { type: 'enrichmentStarted', requestId: 1 },
        { type: 'enrichmentFailed', requestId: 1, error },
      ]);

      expect(state.enrichmentStatus).toBe('error');
      expect(state.enrichmentError).toBe(error);
      expect(state.products).toEqual(PRODUCTS);
      expect(state.summaryStatus).toBe('success');
      expect(state.summaryError).toBeNull();
    });
  });

  describe('request versioning', () => {
    // State of operation 2 while it is loading Phase 1.
    const currentState = reduce([started(1, 1), started(2, 2)]);

    it.each([
      ['summarySucceeded', summaryOk(1)],
      ['summaryFailed', { type: 'summaryFailed', requestId: 1, error: new Error('old') }],
      ['enrichmentStarted', { type: 'enrichmentStarted', requestId: 1 }],
      ['enrichmentSucceeded', { type: 'enrichmentSucceeded', requestId: 1, items: [{ id: 1, brand: 'Old' }] }],
      ['enrichmentFailed', { type: 'enrichmentFailed', requestId: 1, error: new Error('old') }],
    ])('ignores %s from an outdated operation', (_name, staleAction) => {
      const state = reducer(currentState, staleAction);

      expect(state).toBe(currentState);
    });

    it('ignores a late Phase 2 response after the page changed (1 -> 2)', () => {
      const page1Loaded = reduce([started(1, 1), summaryOk(1), { type: 'enrichmentStarted', requestId: 1 }]);
      const page2Loading = reducer(page1Loaded, started(2, 2));

      const state = reducer(page2Loading, {
        type: 'enrichmentSucceeded',
        requestId: 1,
        items: [{ id: 1, brand: 'Old' }],
      });

      expect(state).toBe(page2Loading);
      expect(state.products).toEqual([]);
    });

    it('accepts only the latest operation for the same page (1 -> 2 -> 1)', () => {
      const backOnPage1 = reduce([started(1, 1), started(2, 2), started(3, 1)]);

      const afterStale = reducer(backOnPage1, summaryOk(1));
      const afterCurrent = reducer(afterStale, summaryOk(3));

      expect(afterStale).toBe(backOnPage1);
      expect(afterCurrent.summaryStatus).toBe('success');
      expect(afterCurrent.page).toBe(1);
      expect(afterCurrent.requestId).toBe(3);
    });
  });

  it('throws for an unknown action type', () => {
    const state = reducer(initialState, started(1));

    expect(() => reducer(state, { type: 'typo', requestId: 1 })).toThrow('Unknown action type: typo');
  });
});
