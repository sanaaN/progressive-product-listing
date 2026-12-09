// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ProductListingPage from './ProductListingPage.jsx';
import { useProgressiveProducts } from './useProgressiveProducts.js';

// The hook is tested in F03; here each test sets the state it needs.
vi.mock('./useProgressiveProducts.js', () => ({
  useProgressiveProducts: vi.fn(),
}));

const PRODUCTS = [
  { id: 1, title: 'Lamp', price: 9.99, thumbnail: 'https://cdn.dummyjson.com/1.webp' },
  { id: 2, title: 'Desk', price: 1200, thumbnail: 'https://cdn.dummyjson.com/2.webp' },
];

function renderPage(hookState) {
  const retry = vi.fn();
  useProgressiveProducts.mockReturnValue({
    products: [],
    total: null,
    summaryStatus: 'loading',
    summaryError: null,
    enrichmentStatus: 'idle',
    enrichmentError: null,
    retry,
    ...hookState,
  });
  render(<ProductListingPage page={1} />);
  return { retry };
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('ProductListingPage', () => {
  it('shows a loading status while Phase 1 is loading', () => {
    renderPage({ summaryStatus: 'loading' });

    expect(screen.getByRole('status').textContent).toContain('Loading products…');
    expect(screen.queryByRole('list')).toBeNull();
  });

  it('shows an error with a working retry button when Phase 1 fails', () => {
    const { retry } = renderPage({ summaryStatus: 'error', summaryError: new Error('x') });

    expect(screen.getByRole('alert').textContent).toContain('We couldn’t load the products.');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('shows an empty state when no products are returned', () => {
    renderPage({ summaryStatus: 'success', products: [] });

    expect(screen.getByText('No products found.')).toBeTruthy();
    expect(screen.queryByRole('list')).toBeNull();
  });

  it('shows Phase 1 fields while Phase 2 is loading', () => {
    renderPage({ summaryStatus: 'success', products: PRODUCTS, enrichmentStatus: 'loading' });

    const cards = screen.getAllByRole('listitem');
    expect(cards).toHaveLength(2);

    const lamp = within(cards[0]);
    expect(lamp.getByRole('link', { name: 'Lamp' }).getAttribute('href')).toBe('/products/1');
    expect(lamp.getByRole('img', { name: 'Lamp' }).getAttribute('src')).toBe('https://cdn.dummyjson.com/1.webp');
    expect(lamp.getByText('$9.99')).toBeTruthy();
    expect(within(cards[1]).getByText('$1,200.00')).toBeTruthy();

    expect(screen.queryByText(/stock/i)).toBeNull();
    expect(screen.queryByText(/Rated/)).toBeNull();
  });

  it('shows enrichment fields when available and hides missing ones', () => {
    renderPage({
      summaryStatus: 'success',
      enrichmentStatus: 'success',
      products: [
        { ...PRODUCTS[0], brand: 'Lumo', rating: 4.56, stock: 0 },
        { ...PRODUCTS[1], stock: 3 },
      ],
    });

    const [lamp, desk] = screen.getAllByRole('listitem');
    expect(within(lamp).getByText('Lumo')).toBeTruthy();
    expect(lamp.textContent).toContain('Rated ★ 4.56 out of 5');
    expect(within(lamp).getByText('Out of stock')).toBeTruthy();

    expect(within(desk).getByText('In stock')).toBeTruthy();
    expect(desk.textContent).not.toContain('Rated');
    expect(within(desk).queryByText('Lumo')).toBeNull();
  });

  it('keeps the grid visible and offers a retry when Phase 2 fails', () => {
    const { retry } = renderPage({
      summaryStatus: 'success',
      products: PRODUCTS,
      enrichmentStatus: 'error',
      enrichmentError: new Error('x'),
    });

    expect(screen.getByRole('alert').textContent).toContain('Some product details couldn’t be loaded.');
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('shows a fallback when an image fails to load', () => {
    renderPage({ summaryStatus: 'success', products: PRODUCTS, enrichmentStatus: 'loading' });

    fireEvent.error(screen.getByRole('img', { name: 'Lamp' }));

    expect(screen.queryByRole('img', { name: 'Lamp' })).toBeNull();
    expect(screen.getByText('Image unavailable')).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Desk' })).toBeTruthy();
  });
});
