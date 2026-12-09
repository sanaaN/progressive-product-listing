import { useState } from 'react';
import styles from './ProductCard.module.css';

const priceFormatter = new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' });

/**
 * One product card. Phase 1 fields are always shown. The three enrichment
 * slots (brand, rating, stock) always take the same space: they show a
 * skeleton while Phase 2 is loading, the value when it is available, and
 * stay empty otherwise.
 */
function ProductCard({ product, enrichmentStatus }) {
  const [imageFailed, setImageFailed] = useState(false);
  const isEnriching = enrichmentStatus === 'loading';
  const isEnriched = enrichmentStatus === 'success';

  return (
    <article className={styles.card}>
      <div className={styles.imageBox}>
        {imageFailed ? (
          <div className={styles.imageFallback}>Image unavailable</div>
        ) : (
          <img
            className={styles.image}
            src={product.thumbnail}
            alt={product.title}
            width="300"
            height="300"
            loading="lazy"
            onError={() => setImageFailed(true)}
          />
        )}
      </div>

      <h2 className={styles.title}>
        <a className={styles.link} href={`/products/${product.id}`}>
          {product.title}
        </a>
      </h2>
      <p className={styles.price}>{priceFormatter.format(product.price)}</p>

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
