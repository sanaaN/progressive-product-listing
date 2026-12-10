# Product Listing Page — Progressive Two-Phase Loading

A React application that displays a paginated product catalogue using the [DummyJSON Products API](https://dummyjson.com/docs/products). Products are loaded in two phases: an initial request retrieves essential product information, followed by a background request that enriches the displayed products with brand, rating and stock.

## Getting Started

### Prerequisites

- Node.js 22.22.0+ (22.x or 24.x LTS)
- npm

Developed and tested with Node.js v22.22.0.

### Installation and development

```bash
npm ci
npm run dev
```

Open the local URL displayed by Vite.

No API keys or environment variables are required.

### Available commands

| Command           | Description                  |
|-------------------|------------------------------|
| `npm run dev`     | Start the development server |
| `npm test`        | Run automated tests          |
| `npm run lint`    | Run linting                  |
| `npm run build`   | Create a production build    |
| `npm run preview` | Preview the production build |

**Note:** React Strict Mode is enabled in development, so initial mounting may trigger an additional cancelled request. To observe the loading behavior without development-only effect checks, use  `npm run build ` followed by  `npm run preview `.

## Technology Choices

- **React & JavaScript** — Required by the assessment.
- **Native Fetch & AbortController** — HTTP requests and cancellation without an additional networking library.
- **Zod** — Declarative runtime validation instead of maintaining manual validation checks throughout the data layer.
- **useReducer** — Keeps related state transitions in one place rather than coordinating multiple independent state variables. The reducer is a pure function, allowing state transitions and request-version checks to be tested without React.
- **React Router** — URL-based pagination, direct access to product details and browser navigation.
- **CSS Modules** — Scoped component styles. The UI is simple enough that a styling framework is not needed.

### Development Tools

- **Vite** — Development server and build tooling.
- **Vitest & React Testing Library** — Unit, hook, component and integration testing.
- **Oxlint** — Static code analysis, including React Hooks rules.

## Development Approach

The project was developed using VS Code and Claude Code, following a specification-driven approach.

- [`docs/specs.md`](docs/specs.md) — Detailed functional and technical specifications, including expected behavior, architectural decisions, edge cases and acceptance criteria.
- [`CLAUDE.md`](CLAUDE.md) — Project conventions and guidelines for AI-assisted development.

Implementation was carried out feature by feature, with architectural decisions discussed before implementation and generated code reviewed and tested before moving to the next feature.

## Architecture

The project follows a feature-based structure, separating API requests, data validation, state management and UI components.

```text
src/
├── api/
│   └── fetchClient.js                  # Reusable HTTP client
├── features/
│   └── products/
│       ├── productApi.js               # Endpoints and request parameters
│       ├── productSchema.js            # Validation rules
│       ├── productMapper.js            # Validation and data mapping
│       ├── mergeProducts.js            # ID-based enrichment merge
│       ├── progressiveProductsReducer.js # State transitions
│       ├── useProgressiveProducts.js   # Two-phase loading lifecycle
│       ├── useProductDetails.js        # Individual product loading
│       ├── ProductListingPage.jsx
│       ├── ProductDetailsPage.jsx
│       └── components/
├── App.jsx
└── main.jsx
```

API requests, validation and data transformations are kept outside UI components so they can be reused and tested independently.

Product details are fetched separately from the listing, allowing users to open a product directly without depending on previously loaded data.

## Progressive Data Loading

Each page loads up to 16 products in two phases, using the same pagination offset:

`offset = (page - 1) * 16`

### Phase 1 — Initial Loading

```http
GET /products?limit=16&skip={offset}&select=title,price,thumbnail
```

Fetches the essential product information (ID, title, price and thumbnail) so the grid can render without waiting for Phase 2.

### Phase 2 — Background Enrichment

```http
GET /products?limit=16&skip={offset}
```
After Phase 1 succeeds, a second request fetches the full product objects for the same page. The response is mapped to the additional fields used by the listing: brand, rating and stock.

The grid remains visible and interactive while enrichment is loading. Space is reserved for additional product information and error messages to prevent layout shifts when Phase 2 completes or fails.

Phase 2 is skipped if Phase 1 fails, returns no products or the requested page is out of range.

### Design Decisions

- **Sequential rather than parallel requests:** Prioritizes Phase 1 and avoids unnecessary enrichment requests if the initial load fails. The trade-off is an additional round trip before enrichment completes.
- **Batch rather than individual requests:** Requires only two API requests per successfully loaded, non-empty page, instead of up to 17.
- **Full product payload:** Phase 2 fetches full product objects as specified in the assessment. In production, selecting only the required enrichment fields could reduce the payload size.

## State Management

The `useProgressiveProducts` hook manages the request lifecycle, while `progressiveProductsReducer` handles state transitions.

The state contains:

- `requestId` — identifies the current loading operation.
- `page` — identifies the page the state belongs to.
- `products` — the initial products and their enrichment data.
- `total` — the catalogue size reported by Phase 1.
- `summaryStatus` and `enrichmentStatus` — independent loading statuses.

Each phase has its own status: `idle`, `loading`, `success` or `error`. This allows Phase 1 to remain successful even when Phase 2 is still loading or has failed.

The last known total is preserved during navigation so users can continue moving between valid pages while either phase is loading.

## Pagination and URL State

The current page is stored in the URL (`/products?page=3`) rather than local component state. This preserves the selected page on refresh and supports browser Back and Forward navigation.

- Invalid page values redirect to page 1.
- Pages beyond the total reported by Phase 1 redirect to page 1 without starting Phase 2.
- Pagination buttons remain disabled until the initial product total is known.
- Once the total is available, users can navigate between valid pages while products are loading.

When opening a product, the originating page is passed through React Router's navigation state so that Back to Products returns the user to the same page. Direct access to a product without navigation state defaults to page 1.

## Cancellation and Stale-Response Protection

Each loading operation has its own `AbortController` and a unique, incrementing `requestId`.

### Request Cancellation

The loading operation is managed through `useEffect`. When the page changes, a retry is triggered or the component unmounts, the effect cleanup aborts the previous operation.

Both phases check `signal.aborted` before dispatching results or errors. Cancelled requests do not trigger user-facing error states.

### Request Versioning

Cancellation is not the only safeguard. The reducer checks the  `requestId` of incoming actions against the current operation and ignores outdated actions.

A page number alone is not sufficient because the same page can be requested multiple times.

For example, during rapid navigation:

| Navigation | Request ID | Behavior |
|---|---|---|
| Page 1 | 1 | Starts loading |
| Page 2 | 2 | Aborts operation 1 |
| Page 1 | 3 | Aborts operation 2 |

If operation 1 returns after operation 3 starts, checking only the page number would not distinguish between the two requests. The request version ensures that only operation 3 can update the current state.

### Render-Time Protection

React effects run after rendering. When the requested page changes, the state may still contain products from the previous page before the new effect executes.

The hook compares the requested page with `state.page` and returns a loading state with no products when they differ. This prevents products from the previous page from briefly appearing under the new page number.

## Merge Strategy

Phase 1 is the source of truth for product membership, order and already-visible fields.

The `mergeProducts` function indexes enrichment items by product ID using a `Map`, then iterates over the original product list to merge matching data.

```javascript
mergedProducts.push({ ...enrichment, ...product });
```

Existing product fields are spread last so enrichment cannot overwrite them.

- The original product order, membership and visible fields are preserved.
- Products without matching enrichment remain unchanged.
- Enrichment items with unknown product IDs are ignored.
- Duplicate enrichment IDs are handled by keeping the first occurrence.

A `Map` keeps the lookup simple and avoids repeatedly searching the enrichment array. The merge does not mutate the original arrays or product objects.

## Error Handling and Validation

### Error Handling

- **Phase 1 failure** — Displays an error message with a retry option. Phase 2 does not start.
- **Phase 2 failure** — Displays a non-blocking error message while keeping the initial products visible and usable.
- **Product details** — Handles request failures and not-found responses independently of the listing.

The HTTP client handles unsuccessful HTTP responses and propagates network, JSON parsing and cancellation errors to the caller.

### Data Validation

API responses are validated and mapped before entering application state.

- **Response structure:** Invalid response structures or inconsistent pagination metadata cause the request to fail.
- **Required fields:** Invalid records are excluded from list responses. For the individual product endpoint, invalid required fields cause the response to be rejected.
- **Optional fields:** Missing fields are accepted and invalid values are discarded without rejecting the product.

A non-empty list response containing no valid products is treated as an error rather than an empty catalogue.

Missing or invalid image URLs use the image fallback.

Validation warnings include the validated product ID and field name for invalid optional fields, along with a summary of rejected data. Raw invalid API values are not logged.

## Testing

Tests are written using Vitest and React Testing Library. All network requests are mocked, so the test suite runs independently of the external API.

### Unit Tests

- HTTP response handling, network errors and request cancellation.
- API request parameters, response validation and data mapping.
- Merge correctness, including duplicate IDs, missing enrichment and preservation of existing fields.
- Reducer state transitions and rejection of outdated actions.

### Hook and Component Tests

- Independent loading and error states for both phases.
- Request cancellation, retries and rapid page navigation.
- Pagination boundaries and URL validation.
- Product details loading, navigation and image fallbacks.

### Integration Tests

Integration tests use the real listing components, hooks, reducer, API client and mapper, with only `fetch` mocked.

They verify two main scenarios:

- Phase 1 products are rendered before Phase 2 completes, and enrichment preserves existing product fields, order and membership.
- A delayed enrichment response from an abandoned page cannot modify the currently displayed products.

Controlled promises are used to simulate out-of-order responses without relying on arbitrary timeouts. Some mocks intentionally ignore cancellation to verify that late responses are still handled safely.

## Trade-offs and Assumptions

### Trade-offs

- **Custom data-loading hook:** Native `fetch` and React hooks keep the two-phase loading lifecycle explicit and avoid an additional dependency. The trade-off is that we maintain the request lifecycle and race-condition handling ourselves, whereas a library such as TanStack Query provides built-in caching, retries and request management.
- **No caching or prefetching:** Returning to a page triggers new requests. This increases network usage but avoids cache management and invalidation.
- **Limited retries:** Phase 1 supports manual retry. Phase 2 failures leave the grid usable, but users must reload or revisit the page to recover enrichment. An enrichment-specific retry could be added in production.
- **Strict response structure, lenient record validation:** Invalid response structures or inconsistent pagination cause the entire request to fail, while invalid individual records or optional fields are discarded. This favours displaying valid data over rejecting an entire page, at the cost of potentially displaying fewer than 16 products.

### Assumptions

- Product IDs are stable across requests.
- The total returned by Phase 1 determines pagination boundaries.
- Product information may change between requests; already-visible Phase 1 fields are preserved.
- Prices are displayed in CAD without currency conversion.
- The API endpoints are public and require no authentication.