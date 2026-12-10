// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../../App.jsx';
import { useProgressiveProducts } from './useProgressiveProducts.js';

// The hook is tested in F03; here each test sets the state it needs.
vi.mock('./useProgressiveProducts.js', () => ({
  useProgressiveProducts: vi.fn(),
}));

const PRODUCTS = [
  { id: 1, title: 'Lamp', price: 9.99, thumbnail: 'https://cdn.dummyjson.com/1.webp' },
  { id: 2, title: 'Desk', price: 1200, thumbnail: 'https://cdn.dummyjson.com/2.webp' },
];

// Shows the current URL so tests can check navigation and redirects.
function LocationDisplay() {
  const location = useLocation();
  return <div data-testid="location">{location.pathname + location.search}</div>;
}

function currentUrl() {
  return screen.getByTestId('location').textContent;
}

// Renders the whole app at `url` with an in-memory router.
function renderPage(hookState, url = '/products') {
  const retry = vi.fn();
  useProgressiveProducts.mockReturnValue({
    products: [],
    total: null,
    summaryStatus: 'loading',
    enrichmentStatus: 'idle',
    retry,
    ...hookState,
  });
  render(
    <MemoryRouter initialEntries={[url]}>
      <App />
      <LocationDisplay />
    </MemoryRouter>,
  );
  return { retry };
}

function lastRequestedPage() {
  return useProgressiveProducts.mock.lastCall[0];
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
    const { retry } = renderPage({ summaryStatus: 'error' });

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

  it('keeps the grid visible and usable with a message, without a retry, when Phase 2 fails', () => {
    renderPage({ summaryStatus: 'success', products: PRODUCTS, enrichmentStatus: 'error' });

    expect(screen.getByRole('alert').textContent).toBe('Product details couldn’t load.');
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByRole('link', { name: 'Lamp' }).getAttribute('href')).toBe('/products/1');
  });

  it('shows the image fallback for a product without a thumbnail', () => {
    const [lamp] = PRODUCTS;
    renderPage({ summaryStatus: 'success', products: [{ ...lamp, thumbnail: undefined }], enrichmentStatus: 'success' });

    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.getByText('Image unavailable')).toBeTruthy();
  });

  it('shows a fallback when an image fails to load', () => {
    renderPage({ summaryStatus: 'success', products: PRODUCTS, enrichmentStatus: 'loading' });

    fireEvent.error(screen.getByRole('img', { name: 'Lamp' }));

    expect(screen.queryByRole('img', { name: 'Lamp' })).toBeNull();
    expect(screen.getByText('Image unavailable')).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Desk' })).toBeTruthy();
  });
});

describe('pagination', () => {
  const PAGE_STATE = { summaryStatus: 'success', products: PRODUCTS, enrichmentStatus: 'success' };

  function buttons() {
    return {
      previous: screen.getByRole('button', { name: 'Previous' }),
      next: screen.getByRole('button', { name: 'Next' }),
    };
  }

  it('loads the page from the URL and shows it', () => {
    renderPage({ ...PAGE_STATE, total: 194 }, '/products?page=3');

    expect(lastRequestedPage()).toBe(3);
    expect(screen.getByText('Page 3 of 13')).toBeTruthy();
  });

  it.each(['abc', '0', '-1', '1.5', '1e2'])(
    'loads page 1 and corrects the URL for ?page=%s',
    (value) => {
      renderPage({ summaryStatus: 'loading' }, `/products?page=${value}`);

      expect(useProgressiveProducts).toHaveBeenCalledWith(1);
      expect(useProgressiveProducts).not.toHaveBeenCalledWith(Number(value));
      expect(currentUrl()).toBe('/products');
    },
  );

  it('disables both buttons until the total is known', () => {
    renderPage({ summaryStatus: 'loading', total: null }, '/products?page=2');

    expect(buttons().previous.disabled).toBe(true);
    expect(buttons().next.disabled).toBe(true);
    expect(screen.getByText('Page 2')).toBeTruthy();
  });

  it.each([
    ['first page', '1', true, false],
    ['middle page', '5', false, false],
    ['last page', '13', false, true],
  ])('on the %s, disables only the buttons outside the boundaries', (_name, page, previousDisabled, nextDisabled) => {
    renderPage({ ...PAGE_STATE, total: 194 }, `/products?page=${page}`);

    expect(buttons().previous.disabled).toBe(previousDisabled);
    expect(buttons().next.disabled).toBe(nextDisabled);
  });

  it('navigates to the next page while the current page is still loading', () => {
    renderPage({ summaryStatus: 'loading', total: 194 }, '/products?page=3');

    fireEvent.click(buttons().next);

    expect(currentUrl()).toBe('/products?page=4');
    expect(lastRequestedPage()).toBe(4);
  });

  it('redirects a page past the last page of the total to page 1', () => {
    renderPage({ ...PAGE_STATE, total: 194 }, '/products?page=14');

    expect(currentUrl()).toBe('/products');
    expect(lastRequestedPage()).toBe(1);
  });

  it('shows the empty state without redirecting when a page within the total is empty', () => {
    renderPage({ summaryStatus: 'success', products: [], total: 194 }, '/products?page=2');

    expect(screen.getByText('No products found.')).toBeTruthy();
    expect(currentUrl()).toBe('/products?page=2');
  });

  it('shows the empty state without redirecting when the catalogue is empty', () => {
    renderPage({ summaryStatus: 'success', products: [], total: 0 }, '/products?page=3');

    expect(screen.getByText('No products found.')).toBeTruthy();
    expect(currentUrl()).toBe('/products?page=3');
    expect(buttons().previous.disabled).toBe(true);
    expect(buttons().next.disabled).toBe(true);
  });

  it('redirects / to /products', () => {
    renderPage({ summaryStatus: 'loading' }, '/');

    expect(currentUrl()).toBe('/products');
  });
});
