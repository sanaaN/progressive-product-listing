import { Link } from 'react-router';
import { formatPrice } from '../formatPrice.js';
import styles from './ProductCard.module.css';
import ProductImage from './ProductImage.jsx';

/**
 * One product card. Phase 1 fields are always shown. The three enrichment
 * slots (brand, rating, stock) always take the same space: they show a
 * skeleton while Phase 2 is loading, the value when it is available, and
 * stay empty otherwise.
 */
function ProductCard({ product, enrichmentStatus, page }) {
  const isEnriching = enrichmentStatus === 'loading';
  const isEnriched = enrichmentStatus === 'success';

  return (
    <article className={styles.card}>
      <div className={styles.imageBox}>
        <ProductImage src={product.thumbnail} alt={product.title} />
      </div>

      <h2 className={styles.title}>
        {/* The listing page travels with the link, for "Back to Products". */}
        <Link className={styles.link} to={`/products/${product.id}`} state={{ fromPage: page }}>
          {product.title}
        </Link>
      </h2>
      <p className={styles.price}>{formatPrice(product.price)}</p>

      <div className={styles.enrichment} aria-busy={isEnriching}>
        <p className={styles.slot}>
          {isEnriching && <span className={styles.skeleton} aria-hidden="true" />}
          {isEnriched && product.brand !== undefined && product.brand}
        </p>

        <p className={styles.slot}>
          {isEnriching && <span className={styles.skeleton} aria-hidden="true" />}
          {isEnriched && product.rating !== undefined && (
            <>
              <span className="visually-hidden">Rated </span>
              <span className={styles.star} aria-hidden="true">★</span> {product.rating}
              <span className="visually-hidden"> out of 5</span>
            </>
          )}
        </p>

        <p className={styles.slot}>
          {isEnriching && <span className={styles.skeleton} aria-hidden="true" />}
          {isEnriched && product.stock !== undefined && (product.stock > 0 ? 'In stock' : 'Out of stock')}
        </p>
      </div>
    </article>
  );
}

export default ProductCard;
