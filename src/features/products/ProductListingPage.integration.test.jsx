// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../App.jsx';

// Integration: the real listing page, hook, reducer, API adapter, mapper and
// fetchClient. Only the global fetch is replaced, so the test decides when
// each request responds and with what.

const SUMMARY_URL = (skip) => `https://dummyjson.com/products?limit=16&skip=${skip}&select=title,price,thumbnail`;
const ENRICHMENT_URL = (skip) => `https://dummyjson.com/products?limit=16&skip=${skip}`;

function summary(id, title, price) {
  return { id, title, price, thumbnail: `https://cdn.dummyjson.com/${id}.webp` };
}

function page(products, skip) {
  return { products, total: 40, skip, limit: products.length };
}

let requests;

beforeEach(() => {
  requests = [];
  // Ignores the abort signal on purpose, so an abandoned request can still
  // respond late and the request version check is exercised.
  vi.stubGlobal(
    'fetch',
    vi.fn((url, { signal }) => {
      return new Promise((resolve) => {
        requests.push({
          url,
          signal,
          respond: (data) => resolve({ ok: true, status: 200, statusText: 'OK', json: async () => data }),
        });
      });
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** Responds to the pending request for `url` and lets React apply the result. */
async function respond(url, data) {
  const request = requests.find((candidate) => candidate.url === url);
  expect(request, `request for ${url}`).toBeDefined();
  await act(async () => {
    request.respond(data);
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

function cards() {
  return screen.getAllByRole('listitem').map((item) => ({
    title: within(item).getByRole('link').textContent,
    image: within(item).getByRole('img').getAttribute('src'),
    text: item.textContent,
  }));
}

describe('product listing integration', () => {
  it('renders Phase 1 first, then merges Phase 2 without changing the existing card fields', async () => {
    render(
      <MemoryRouter initialEntries={['/products']}>
        <App />
      </MemoryRouter>,
    );

    await respond(SUMMARY_URL(0), page([summary(1, 'Lamp', 9.99), summary(2, 'Desk', 1200)], 0));

    // Phase 1 is visible while Phase 2 is still pending.
    const phase1Cards = cards();
    expect(phase1Cards.map((card) => card.title)).toEqual(['Lamp', 'Desk']);
    expect(phase1Cards[0].text).toContain('$9.99');
    expect(phase1Cards[1].text).toContain('$1,200.00');
    expect(document.querySelectorAll('[aria-busy="true"]')).toHaveLength(2);
    expect(requests.map((request) => request.url)).toContain(ENRICHMENT_URL(0));

    // Full products in another order, with different Phase 1 fields, a
    // duplicate id and an id that is not on the page.
    await respond(
      ENRICHMENT_URL(0),
      page(
        [
          { id: 2, title: 'Changed', price: 1, thumbnail: 'https://cdn.dummyjson.com/x.webp', brand: 'Oak', stock: 0 },
          { id: 1, title: 'Changed', price: 1, brand: 'Lumo', rating: 4.5, stock: 3 },
          { id: 1, brand: 'Duplicate' },
          { id: 99, brand: 'Not on this page' },
        ],
        0,
      ),
    );

    const enrichedCards = cards();
    expect(enrichedCards.map(({ title, image }) => ({ title, image }))).toEqual(
      phase1Cards.map(({ title, image }) => ({ title, image })),
    );
    expect(enrichedCards[0].text).toContain('$9.99');
    expect(enrichedCards[0].text).toContain('Lumo');
    expect(enrichedCards[0].text).toContain('4.5');
    expect(enrichedCards[0].text).toContain('In stock');
    expect(enrichedCards[1].text).toContain('$1,200.00');
    expect(enrichedCards[1].text).toContain('Out of stock');
    expect(document.body.textContent).not.toContain('Changed');
    expect(document.body.textContent).not.toContain('Duplicate');
    expect(document.body.textContent).not.toContain('Not on this page');
    expect(document.querySelectorAll('[aria-busy="true"]')).toHaveLength(0);
  });

  it('keeps page 2 unchanged when the abandoned page 1 enrichment arrives last', async () => {
    render(
      <MemoryRouter initialEntries={['/products']}>
        <App />
      </MemoryRouter>,
    );
    await respond(SUMMARY_URL(0), page([summary(1, 'Lamp', 9.99), summary(2, 'Desk', 1200)], 0));

    // Leave page 1 while its Phase 2 request is still pending.
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    });
    const abandoned = requests.find((request) => request.url === ENRICHMENT_URL(0));
    expect(abandoned.signal.aborted).toBe(true);

    // Page 2 loads completely.
    await respond(SUMMARY_URL(16), page([summary(17, 'Chair', 50), summary(18, 'Shelf', 80)], 16));
    await respond(ENRICHMENT_URL(16), page([{ id: 17, brand: 'Birch' }, { id: 18, brand: 'Pine' }], 16));
    const page2 = document.querySelector('main').textContent;
    expect(screen.getByText('Page 2 of 3')).toBeTruthy();
    expect(cards().map((card) => card.title)).toEqual(['Chair', 'Shelf']);

    // The abandoned page 1 enrichment responds last. It uses a page 2 id and
    // fields page 2 does not have, so without the cancellation and request
    // version checks it would visibly change page 2 (existing fields such as
    // the brand are already protected by the merge).
    await respond(ENRICHMENT_URL(0), page([{ id: 17, rating: 1.2, stock: 0 }], 0));

    expect(document.querySelector('main').textContent).toBe(page2);
    expect(document.body.textContent).not.toContain('1.2');
    expect(document.body.textContent).not.toContain('Out of stock');
    expect(document.body.textContent).not.toContain('Lamp');
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
