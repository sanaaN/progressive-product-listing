// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, useLocation, useNavigate } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '../../api/fetchClient.js';
import App from '../../App.jsx';
import { fetchProduct, fetchProductEnrichment, fetchProductSummaries } from './productApi.js';

vi.mock('./productApi.js', () => ({
  fetchProduct: vi.fn(),
  fetchProductSummaries: vi.fn(),
  fetchProductEnrichment: vi.fn(),
}));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const FULL_PRODUCT = {
  id: 5,
  title: 'Desk Lamp',
  price: 1200,
  thumbnail: 'https://cdn.dummyjson.com/5/thumbnail.webp',
  images: ['https://cdn.dummyjson.com/5/1.webp', 'https://cdn.dummyjson.com/5/2.webp'],
  description: 'A bright lamp.',
  brand: 'Lumo',
  category: 'home-decoration',
  discountPercentage: 10.48,
  rating: 4.56,
  stock: 0,
  availabilityStatus: 'Out of Stock',
  sku: 'LMP-001',
  weight: 4,
  dimensions: { width: 15.14, height: 13.08, depth: 22.99 },
  tags: ['home', 'lighting'],
  shippingInformation: 'Ships in 1 week',
  warrantyInformation: '1 year warranty',
  returnPolicy: '30 days return policy',
  minimumOrderQuantity: 2,
  reviews: [{ rating: 5, comment: 'Great lamp!', date: '2025-04-30T09:41:02.053Z', reviewerName: 'Ann Lee' }],
};

/**
 * Makes each fetchProduct call return a promise the test settles by hand.
 * rejectOnAbort: true behaves like real fetch; false ignores the abort so a
 * response can arrive late.
 */
function controlProductCalls({ rejectOnAbort }) {
  const calls = [];
  fetchProduct.mockImplementation((id, { signal }) => {
    return new Promise((resolve, reject) => {
      calls.push({ id, signal, resolve, reject });
      if (rejectOnAbort) {
        signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      }
    });
  });
  return calls;
}

async function settle(callback) {
  await act(async () => {
    callback();
  });
}

// Test-only controls: shows the current URL and navigates from code.
function TestControls() {
  const location = useLocation();
  const navigate = useNavigate();
  return (
    <div>
      <div data-testid="location">{location.pathname + location.search}</div>
      <button type="button" onClick={() => navigate('/products/6')}>
        Go to product 6
      </button>
      <button type="button" onClick={() => navigate('/products/5')}>
        Go to product 5
      </button>
    </div>
  );
}

function renderAt(url) {
  render(
    <MemoryRouter initialEntries={[url]}>
      <App />
      <TestControls />
    </MemoryRouter>,
  );
}

function currentUrl() {
  return screen.getByTestId('location').textContent;
}

let calls;

beforeEach(() => {
  calls = controlProductCalls({ rejectOnAbort: true });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

// ---------------------------------------------------------------------------
// Loading and content
// ---------------------------------------------------------------------------

describe('ProductDetailsPage', () => {
  it('loads the product from the URL and shows all sections', async () => {
    renderAt('/products/5');

    expect(screen.getByRole('status').textContent).toContain('Loading product…');
    expect(fetchProduct).toHaveBeenCalledWith(5, { signal: calls[0].signal });

    await settle(() => calls[0].resolve(FULL_PRODUCT));

    expect(screen.getByRole('heading', { level: 1, name: 'Desk Lamp' })).toBeTruthy();
    const text = document.body.textContent;
    expect(text).toContain('$1,200.00');
    expect(text).toContain('10.48% off');
    expect(text).toContain('A bright lamp.');
    expect(text).toContain('Lumo');
    expect(text).toContain('4.56 out of 5');
    expect(text).toContain('Out of stock');
    expect(text).toContain('LMP-001');
    expect(text).toContain('15.14 × 13.08 × 22.99');
    expect(text).toContain('home, lighting');
    expect(text).toContain('Ships in 1 week');
    expect(text).toContain('30 days return policy');
    expect(text).toContain('Ann Lee');
    expect(text).toContain('Great lamp!');
    expect(screen.getByRole('heading', { name: 'Specifications' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Shipping and policies' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Customer reviews' })).toBeTruthy();
    expect(screen.getAllByRole('img')).toHaveLength(2);
  });

  it('renders a product with only the required fields and hides empty sections', async () => {
    renderAt('/products/5');

    await settle(() => calls[0].resolve({ id: 5, title: 'Minimal', price: 1 }));

    expect(screen.getByRole('heading', { level: 1, name: 'Minimal' })).toBeTruthy();
    expect(screen.getByText('$1.00')).toBeTruthy();
    expect(screen.getByText('Image unavailable')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Specifications' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Shipping and policies' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Customer reviews' })).toBeNull();
    expect(document.body.textContent).not.toContain('% off');
  });

  it('shows the thumbnail when the images list is empty', async () => {
    renderAt('/products/5');

    await settle(() => calls[0].resolve({ ...FULL_PRODUCT, images: [] }));

    const images = screen.getAllByRole('img');
    expect(images).toHaveLength(1);
    expect(images[0].getAttribute('src')).toBe(FULL_PRODUCT.thumbnail);
    expect(screen.queryByText('Image unavailable')).toBeNull();
  });

  // -------------------------------------------------------------------------
  // Not found and errors
  // -------------------------------------------------------------------------

  it.each(['abc', '0', '1.5', '-1'])('shows not found for the invalid id "%s" without a request', (rawId) => {
    renderAt(`/products/${rawId}`);

    expect(screen.getByRole('heading', { name: 'Product not found' })).toBeTruthy();
    expect(fetchProduct).not.toHaveBeenCalled();
  });

  it('shows not found without a retry when the API returns 404', async () => {
    renderAt('/products/999');

    await settle(() => calls[0].reject(new HttpError(404, 'Request failed with status 404')));

    expect(screen.getByRole('heading', { name: 'Product not found' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('shows an error with a retry that loads the product again', async () => {
    renderAt('/products/5');
    await settle(() => calls[0].reject(new HttpError(500, 'Request failed with status 500')));

    expect(screen.getByRole('alert').textContent).toContain('We couldn’t load this product.');

    await settle(() => fireEvent.click(screen.getByRole('button', { name: 'Try again' })));

    expect(screen.getByRole('status').textContent).toContain('Loading product…');
    expect(calls).toHaveLength(2);

    await settle(() => calls[1].resolve(FULL_PRODUCT));

    expect(screen.getByRole('heading', { level: 1, name: 'Desk Lamp' })).toBeTruthy();
  });

  // -------------------------------------------------------------------------
  // Cancellation and outdated responses
  // -------------------------------------------------------------------------

  it('cancels the request when the product id changes', async () => {
    renderAt('/products/5');

    await settle(() => fireEvent.click(screen.getByRole('button', { name: 'Go to product 6' })));

    expect(calls[0].signal.aborted).toBe(true);
    expect(calls[1].id).toBe(6);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('ignores a late response for the previous product', async () => {
    calls = controlProductCalls({ rejectOnAbort: false });
    renderAt('/products/5');

    await settle(() => fireEvent.click(screen.getByRole('button', { name: 'Go to product 6' })));
    await settle(() => calls[1].resolve({ id: 6, title: 'Chair', price: 50 }));
    await settle(() => calls[0].resolve(FULL_PRODUCT));

    expect(screen.getByRole('heading', { level: 1, name: 'Chair' })).toBeTruthy();
    expect(screen.queryByText('Desk Lamp')).toBeNull();
  });

  it('ignores a late error for the previous product', async () => {
    calls = controlProductCalls({ rejectOnAbort: false });
    renderAt('/products/5');

    await settle(() => fireEvent.click(screen.getByRole('button', { name: 'Go to product 6' })));
    await settle(() => calls[1].resolve({ id: 6, title: 'Chair', price: 50 }));
    await settle(() => calls[0].reject(new HttpError(500, 'Server error')));

    expect(screen.getByRole('heading', { level: 1, name: 'Chair' })).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows loading, not the earlier result, when returning to a product (5 -> 6 -> 5)', async () => {
    renderAt('/products/5');
    await settle(() => calls[0].resolve(FULL_PRODUCT));

    await settle(() => fireEvent.click(screen.getByRole('button', { name: 'Go to product 6' })));
    await settle(() => fireEvent.click(screen.getByRole('button', { name: 'Go to product 5' })));

    expect(calls[1].signal.aborted).toBe(true);
    expect(calls[2].id).toBe(5);
    expect(screen.getByRole('status').textContent).toBe('Loading product…');
    expect(screen.queryByText('Desk Lamp')).toBeNull();

    await settle(() => calls[2].resolve(FULL_PRODUCT));

    expect(screen.getByRole('heading', { level: 1, name: 'Desk Lamp' })).toBeTruthy();
  });

  it('cancels the request when leaving the page', async () => {
    fetchProductSummaries.mockReturnValue(new Promise(() => {}));
    renderAt('/products/5');

    await settle(() => fireEvent.click(screen.getByRole('link', { name: 'Back to Products' })));

    expect(currentUrl()).toBe('/products');
    expect(calls[0].signal.aborted).toBe(true);
  });

  // -------------------------------------------------------------------------
  // Navigation
  // -------------------------------------------------------------------------

  it('opens a product from listing page 3 and goes back to page 3', async () => {
    fetchProductSummaries.mockResolvedValue({
      products: [{ id: 5, title: 'Desk Lamp', price: 1200, thumbnail: 'https://cdn.dummyjson.com/5.webp' }],
      total: 194,
      skip: 32,
      limit: 1,
    });
    fetchProductEnrichment.mockReturnValue(new Promise(() => {}));
    renderAt('/products?page=3');
    await settle(() => {});

    const card = screen.getByRole('listitem');
    await settle(() => fireEvent.click(within(card).getByRole('link', { name: 'Desk Lamp' })));

    expect(currentUrl()).toBe('/products/5');
    expect(fetchProduct).toHaveBeenCalledWith(5, expect.anything());

    await settle(() => fireEvent.click(screen.getByRole('link', { name: 'Back to Products' })));

    expect(currentUrl()).toBe('/products?page=3');
  });

  it('goes back to page 1 when the product URL was opened directly', async () => {
    fetchProductSummaries.mockReturnValue(new Promise(() => {}));
    renderAt('/products/5');

    expect(screen.getByRole('link', { name: 'Back to Products' }).getAttribute('href')).toBe('/products');
  });
});
