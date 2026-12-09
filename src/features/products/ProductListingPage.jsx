import ProductGrid from './components/ProductGrid.jsx';
import styles from './ProductListingPage.module.css';
import { useProgressiveProducts } from './useProgressiveProducts.js';

function ProductListingPage({ page }) {
  const { products, summaryStatus, enrichmentStatus, retry } = useProgressiveProducts(page);
  const hasProducts = summaryStatus === 'success' && products.length > 0;

  return (
    <main className={styles.page}>
      <h1 className={styles.heading}>Products</h1>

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
