import { Navigate, useSearchParams } from 'react-router';
import Pagination from './components/Pagination.jsx';
import ProductGrid from './components/ProductGrid.jsx';
import { PAGE_SIZE } from './productApi.js';
import { pageInputSchema } from './productSchema.js';
import styles from './ProductListingPage.module.css';
import { useProgressiveProducts } from './useProgressiveProducts.js';

/**
 * Converts the ?page= value to a page number, or null if it is not valid.
 * Only plain digits are accepted ("abc", "1.5", "-1", "1e2" are rejected);
 * the positive safe integer and offset rules are reused from F02.
 */
function parsePage(rawPage) {
  if (!/^\d+$/.test(rawPage)) {
    return null;
  }
  const result = pageInputSchema.safeParse(Number(rawPage));
  return result.success ? result.data : null;
}

function ProductListingPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const rawPage = searchParams.get('page');
  const parsedPage = rawPage === null ? 1 : parsePage(rawPage);
  const page = parsedPage ?? 1;

  const { products, total, summaryStatus, enrichmentStatus, retry } = useProgressiveProducts(page);
  const hasProducts = summaryStatus === 'success' && products.length > 0;
  const totalPages = total === null ? null : Math.ceil(total / PAGE_SIZE);

  // Invalid ?page= value: correct the URL to page 1 (already being loaded).
  if (parsedPage === null) {
    return <Navigate to="/products" replace />;
  }

  // Page past the end: Phase 1 returned no products although the catalogue
  // is not empty. Phase 2 was not started (F03 skips it for empty pages).
  const isOutOfRange = summaryStatus === 'success' && products.length === 0 && total > 0;
  if (isOutOfRange && page !== 1) {
    return <Navigate to="/products" replace />;
  }

  function goToPage(nextPage) {
    setSearchParams({ page: String(nextPage) });
  }

  return (
    <main className={styles.page}>
      <h1 className={styles.heading}>Products</h1>

      <Pagination page={page} totalPages={totalPages} onPageChange={goToPage} />

      {summaryStatus === 'loading' && (
        <p className={styles.message} role="status">
          Loading products…
        </p>
      )}

      {summaryStatus === 'error' && (
        <div className={`${styles.message} ${styles.error}`} role="alert">
          <p>We couldn’t load the products.</p>
          <button className={styles.button} type="button" onClick={retry}>
            Try again
          </button>
        </div>
      )}

      {summaryStatus === 'success' && products.length === 0 && (
        <p className={styles.message}>No products found.</p>
      )}

      {hasProducts && (
        <>
          {/* Always rendered with a fixed height, so the banner never moves the grid. */}
          <div className={styles.notice}>
            {enrichmentStatus === 'error' && (
              <div className={styles.error} role="alert">
                <p>Some product details couldn’t be loaded.</p>
                <button className={styles.button} type="button" onClick={retry}>
                  Try again
                </button>
              </div>
            )}
          </div>
          <ProductGrid products={products} enrichmentStatus={enrichmentStatus} />
        </>
      )}
    </main>
  );
}

export default ProductListingPage;
