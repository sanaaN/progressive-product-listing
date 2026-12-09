import { Navigate, useSearchParams } from 'react-router';
import Pagination from './components/Pagination.jsx';
import ProductGrid from './components/ProductGrid.jsx';
import { PAGE_SIZE } from './productApi.js';
import { pageInputSchema, parseIntegerParam } from './productSchema.js';
import styles from './ProductListingPage.module.css';
import { useProgressiveProducts } from './useProgressiveProducts.js';

function ProductListingPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const rawPage = searchParams.get('page');
  const parsedPage = rawPage === null ? 1 : parseIntegerParam(rawPage, pageInputSchema);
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
          <ProductGrid products={products} enrichmentStatus={enrichmentStatus} page={page} />
        </>
      )}
    </main>
  );
}

export default ProductListingPage;
