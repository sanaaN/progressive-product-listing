# Product Listing Page — Technical Specification

## 1. Overview

Build a Product Listing Page (PLP) using React, modular JavaScript and the DummyJSON Products API.

Products are loaded in two phases:

- **Phase 1 — Initial loading:** Fetch product IDs, titles, prices and thumbnails for the current page and render the grid as soon as the data is available.
- **Phase 2 — Background enrichment:** Fetch full product data for the same page and merge additional fields by ID without changing the existing product order, visible fields or layout.

Users can browse 16 products per page, navigate using Next and Previous buttons, and view individual product details.

Each phase handles its own loading and error states. The product grid remains usable while enrichment is pending or fails, and outdated requests must never update the current page.

The data-loading layer should be reusable, maintainable, testable and independent of UI components.

## 2. Scope

### In scope

- Product listing, two-phase loading, pagination and product details.
- API response validation and mapping.
- Request cancellation and stale-response protection.
- Loading and error states.
- Responsive UI.
- Automated tests and setup documentation.

### Out of scope

- Authentication, shopping cart and checkout.
- Search, filtering and sorting.
- Custom backend, persistent caching and prefetching.
- Docker and CI/CD.

## 3. Technical Stack

| Responsibility | Technology |
|---|---|
| UI | React |
| Language | JavaScript (ES modules) |
| Build Tool | Vite |
| HTTP requests | Native fetch, AbortController |
| State management | Custom hook, useReducer |
| Data validation | Zod |
| Routing | React Router |
| Styling | CSS Modules and global CSS |
| Testing | Vitest, React Testing Library |
| Network mocking | Controlled fetch mocks; MSW if needed |
| Linting | Oxlint |


## 4. Functional Requirements

### F01 — HTTP Client

Create a reusable fetchClient.js module independent of React and product-specific logic.

**Requirements:**

- Use native fetch with a URL and optional request options, including an AbortSignal provided by the caller.
- Return parsed JSON on success.
- Throw an `HttpError` with the status code and message when `response.ok` is false.
- Let network, JSON parsing and cancellation errors reach the caller unchanged.
- Leave cancellation, retries and UI error handling to the caller.

**Acceptance criteria:**

- Successful responses return parsed JSON.
- HTTP errors expose the corresponding status code and message.
- Network and JSON parsing errors reach the caller unchanged.
- Requests can be cancelled during fetching or response body reading without being treated as failures.
- Unit tests cover these scenarios using mocked fetch responses.

**Dependencies:** None.

### F02 — Product API and Data Model

Keep product API requests, validation and data mapping separate from application state and UI.

**Requirements:**

- Create separate functions to fetch product summaries, full product pages and individual products using the endpoints defined in API Contracts and Internal Models.
- Use `fetchClient` and pass the caller's `AbortSignal`.
- Use a page size of 16 and calculate the offset from the page number.
- Validate API responses using Zod and map them to the internal models defined in Section 6.
- Isolate validation failures:
  - Reject responses with invalid structure, pagination metadata or request-response inconsistencies.
  - Phase 1: exclude products with invalid required fields while preserving the order of valid products; discard an invalid thumbnail.
  - Phase 2: exclude items with invalid IDs and discard invalid optional fields.
  - Product details: reject invalid required fields and discard invalid optional fields and reviews.
  - Treat non-empty list responses containing no valid products as validation failures.
  - Preserve pagination metadata without fetching replacement products.
  - Report validation issues without exposing raw API values: one warning per invalid optional field (validated product ID and field name) and one warning per response with the context and rejection count. Missing optional fields are not reported or counted.
- Validate product IDs and pagination inputs.
- Remove duplicate Phase 1 products by ID, keeping the first valid occurrence and preserving order.

**Acceptance criteria:**

- Valid requests use the correct endpoints and parameters and return mapped product data.
- Invalid inputs are rejected before making an API request.
- Invalid response structure, pagination metadata or `skip`/`id` mismatches result in a validation error.
- Invalid products are excluded and invalid optional fields are discarded without rejecting valid data.
- A non-empty response with no valid products results in a validation error.
- Original pagination metadata is preserved after products are excluded or deduplicated.
- Missing optional fields are handled without rejecting otherwise valid responses.
- Phase 1 responses containing duplicate product IDs return unique products while preserving their original order.
- Unit tests cover request parameters, validation, mapping and deduplication.

**Dependencies:** F01.

### F03 — Progressive Data Loading

Use a custom React hook, useReducer and reusable JavaScript functions to manage the two loading phases and merge product data.

**Requirements:**

**Loading and state**

- Fetch Phase 1 data and update the state without waiting for Phase 2.
- Once Phase 1 succeeds, start a single batch request for Phase 2 if the page is valid and contains products.
- Manage loading, success and error states separately for each phase.
- Distinguish missing enrichment data from data that is still loading.

**Merge logic**

- Merge Phase 2 data by product ID without changing the original product list, order, title, price or thumbnail.
- Do not introduce duplicates; when enrichment IDs are duplicated, use the first item.
- Ignore IDs that are not in the Phase 1 response and keep products that have no enrichment data.

**Cancellation and retries**

- Use AbortController to cancel active requests when the page changes or the component unmounts.
- Use a unique request version for each loading operation to prevent outdated responses and errors from either phase from updating the current state.
- Support a manual retry that restarts both loading phases.
- Apply the same cancellation and request version checks to retries.

**Acceptance criteria:**

- The grid renders Phase 1 products while Phase 2 is loading.
- Enrichment adds product details without duplicates or changes to Phase 1 fields, order or membership.
- Phase 2 does not start when Phase 1 fails, the requested page is out of range or no products are returned.
- The grid remains visible and usable if Phase 2 fails.
- Products with missing enrichment data no longer show a loading state once Phase 2 completes.
- Rapid navigation, including 1 → 2 → 1, never displays stale products or errors.
- Cancelled requests do not trigger error states.
- Retrying prevents older requests from updating the state.
- Automated tests cover merge logic, independent phase states, cancellation, retries and race conditions.

**Dependencies:** F02.

### F04 — Product Listing

Render a responsive grid of product cards using the progressive data-loading layer.

**Requirements:**

**Product cards**

- Display 16 products per page, or fewer if there are not enough remaining or some products were excluded by validation.
- Display Phase 1 fields as soon as they are available:
  - Product thumbnail.
  - Title.
  - Price formatted in CAD.
- Display Phase 2 fields when available:
  - Product brand.
  - Rating with a star icon and numeric value.
  - Stock availability (In stock if stock > 0, Out of stock if stock = 0).
- Provide a fallback for missing or failed images.
- Link each product to its details page.

**Layout**

- Reserve space for images, brand, rating and stock to avoid layout shifts.
- Show skeleton placeholders for enrichment fields while Phase 2 is loading.
- Hide missing enrichment fields or fields that could not be loaded, but keep their reserved space.

**Loading and error states**

- Show an initial loading placeholder while Phase 1 is loading.
- Show an empty state when no products are returned.
- Show an error message with a retry option if Phase 1 fails.
- If Phase 2 fails, show a non-blocking page-level error message without hiding the grid.


**Acceptance criteria:**

- Products appear before Phase 2 completes.
- Enrichment fields appear without shifting or flickering the cards.
- The grid remains visible and usable when Phase 2 fails.
- Missing enrichment fields are hidden without changing the layout or displaying misleading values.
- Loading states, error messages and interactive elements are accessible.
- The grid adapts to mobile and desktop screens.
- Automated UI tests cover progressive rendering, loading states and error handling.

**Dependencies:** F03.

### F05 — Pagination

Allow users to navigate between product listing pages.

**Requirements:**

**Pagination behavior**

- Provide Next and Previous buttons only and display the current page number.
- Calculate page boundaries using the Phase 1 total and page size.
- Disable both buttons until the first successful Phase 1 response provides the total.
- Disable Previous on the first page and Next on the last page.
- Keep the last known total while loading another page and update it after each successful Phase 1 response.
- Allow navigation during either loading phase as long as the target page is within the known boundaries.
- Start a new two-phase loading operation through F03 when the page changes.

**URL and page validation**

- Store the current page in the URL (e.g. /products?page=3).
- Default to page 1 if the page parameter is missing, is not a positive safe integer or produces an invalid offset.
- If the total is unknown, fetch the requested page. If the Phase 1 response shows that the page is out of range, redirect to page 1 without starting Phase 2.
- If the total is zero, show the empty state and disable pagination without redirecting repeatedly.
- Use React Router's replace navigation when correcting invalid or out-of-range pages.
- Redirect / to /products using replace navigation.

**Acceptance criteria:**

- Both buttons are disabled until the total is available.
- The current page number is correct, and each request uses the correct offset.
- Users cannot navigate outside the known page boundaries.
- Invalid or out-of-range pages redirect to page 1.
- An empty catalogue shows the empty state without a redirect loop.
- Users can navigate during either loading phase without displaying outdated products or errors.
- Refreshing the page or using browser Back and Forward restores the selected page.
- Opening / redirects to the listing on page 1.
- Automated tests cover pagination boundaries, URL handling and navigation during loading.

**Dependencies:** F03, F04.

### F06 — Product Details

Build a dedicated product details page using React Router.

**Requirements:**

**Product information**

- Use the `/products/:id` route and validate the product ID before making an API request.
- Fetch the product using its individual endpoint, without depending on listing enrichment.
- Display available product information in the following sections:

  - **Product overview:** Images, title, brand, category, description, price, discount, rating, stock and availability.
  - **Specifications:** SKU, weight, dimensions and tags.
  - **Shipping and policies:** Shipping information, warranty, return policy and minimum order quantity.
  - **Customer reviews:** Reviewer name, rating, comment and date.

- Display the API price and discount percentage. Do not calculate an original price unless supported by the API contract.
- Hide missing optional fields and provide a fallback for failed images.
- Do not display reviewer email addresses or internal API metadata.

**Loading and error handling**

- Show loading, not-found and error states, with retry where appropriate.
- Cancel active requests when leaving the page or changing the product ID.
- Prevent outdated responses and errors from updating the current product details.

**Navigation**

- Pass the originating listing page through React Router's navigation state.
- Provide a Back to Products link that restores this page, defaulting to page 1 when unavailable.

**Acceptance criteria:**

- Selecting a product opens its details page.
- Opening a product URL directly loads its details without relying on the listing data.
- Available product information is displayed in clearly organized sections.
- Missing or invalid optional fields do not prevent the page from rendering.
- Invalid product IDs do not trigger API requests.
- Missing products and failed requests show the appropriate states.
- Outdated responses and errors do not update the current page.
- Back to Products restores the originating listing page or defaults to page 1.
- Automated tests cover product loading, missing fields, error states, cancellation and navigation.

**Dependencies:** F02, F04.


## 5. Non-Functional Requirements

- **Performance:** Render initial product data without waiting for enrichment and avoid layout shifts.
- **Reliability:** Handle cancellation, outdated responses and partial failures without affecting valid data.
- **Security:** Validate external data and route inputs, use HTTPS and safe image URLs, avoid rendering raw HTML from the API and never commit secrets.
- **Maintainability:** Keep API requests, validation, mapping, merge logic, state management and UI separate. Prefer small, reusable modules and avoid unnecessary abstractions.
- **Accessibility:** Use semantic HTML, accessible controls, loading and error messages, descriptive image alt text and keyboard navigation.
- **Responsiveness:** Support mobile and desktop screens.
- **Code quality:** Write focused automated tests and ensure tests, linting and the production build pass.

## 6. API Contracts and Internal Models

Base URL: `https://dummyjson.com`

| Operation | Endpoint |
|---|---|
| Phase 1 — Product summaries | `GET /products?limit=16&skip={offset}&select=title,price,thumbnail` |
| Phase 2 — Enrichment | `GET /products?limit=16&skip={offset}` |
| Product details | `GET /products/{id}` |

Page numbering starts at 1.

`offset = (page - 1) * 16`

### Internal Models

| Model | Fields |
|---|---|
| Product summary | `id`, `title`, `price`, `thumbnail` |
| Product enrichment | `id`, `rating`, `stock`, `brand` |
| Listing product | Product summary + available enrichment fields |
| Product review | `rating`, `comment`, `date`, `reviewerName` |
| Page response | `products`, `total`, `skip`, `limit` |

**Product details:**

- General: `id`, `title`, `price`, `thumbnail`, `description`, `brand`, `category`.
- Images: `images`.
- Pricing and availability: `discountPercentage`, `rating`, `stock`, `availabilityStatus`.
- Specifications: `sku`, `weight`, `dimensions`, `tags`.
- Shipping and policies: `warrantyInformation`, `shippingInformation`, `returnPolicy`, `minimumOrderQuantity`.
- Reviews: `reviews` (list of product reviews).

### Validation and mapping

- Verify the API contract before defining the Zod schemas, especially which fields are optional.
- Map API responses to the internal models, keeping only the fields used by the application.
- Phase 2 fetches full product objects but maps only the fields needed for listing enrichment.
- Required fields: summary `id`, `title`, `price`; enrichment `id`; details `id`, `title`, `price`.
- Optional fields may be absent; invalid optional values are discarded.
- Reviews without a rating or comment are excluded.
- Page responses contain at most 16 products and a `limit` of at most 16; empty pages with `limit: 0` are valid.
- Reject pages with more products than remain after `skip`; fewer products are accepted.
- Preserve Phase 1 fields, product order, membership and pagination metadata when merging enrichment data.


## 7. Architecture

Use a feature-based structure and keep API requests, data processing, state management and UI separate.

Proposed directory structure:

```text
src/
  api/
    fetchClient.js
  features/
    products/
      productApi.js
      productSchema.js
      productMapper.js
      mergeProducts.js
      useProgressiveProducts.js
      components/
      ProductListingPage.jsx
      ProductDetailsPage.jsx
  App.jsx
  main.jsx
  index.css
```

Data flow: API → fetch client → validation and mapping → state management → React components.

Keep API requests and data processing outside UI components.

The directory structure is a starting point and can evolve as features are implemented. Create files when needed and extract additional modules when they improve readability, reusability or testability.

## 8. Assumptions and Technical Decisions

### Assumptions

- Product IDs are stable across API requests.
- The selected API endpoints do not require authentication.
- Prices are displayed in CAD without currency conversion.

### Technical decisions

- Start enrichment after Phase 1 succeeds to prioritize the initial grid and keep the loading logic simple.
- Use a single batch request for enrichment instead of one request per product to reduce network overhead.
- Use Phase 1 as the source of truth for the product list, order, visible fields and pagination metadata.
- Remove duplicate Phase 1 products by ID, keeping the first valid occurrence; duplicate enrichment items are resolved by the merge (first item wins).
- Use both `AbortController` and request versions. Cancellation avoids unnecessary work, while request versions prevent outdated responses from updating the state.
- Fetch product details independently so the details page does not depend on the listing.
- Validate and map only the API fields used by the application.
- Isolate validation failures at product and optional-field levels to preserve valid data.
- Use lightweight console diagnostics instead of external monitoring.
- Use manual retries and avoid caching, prefetching and automatic retries to keep the implementation simple.
- Use CSS Modules for component styles and global CSS for shared styles.


## 9. Definition of Done

### For each feature

- [ ] All requirements and acceptance criteria are met.
- [ ] Relevant automated tests are written.
- [ ] Code is reviewed for correctness, readability and unnecessary complexity.
- [ ] All tests, linting and production build pass.
- [ ] Changes are approved, committed and pushed before starting the next feature.

### Before submission

- [ ] All features work in the browser.
- [ ] Loading, error, retry, cancellation and race-condition scenarios are verified.
- [ ] Responsive layout and accessibility are checked.
- [ ] All tests, linting and production build pass.
- [ ] README covers setup instructions, architectural decisions, two-phase loading, merge logic, stale-response protection, assumptions and tradeoffs.
- [ ] No secrets or private information are included in the repository.
- [ ] The GitHub repository is public.
