import { useState } from 'react';
import styles from './ProductImage.module.css';

/**
 * Product image that fills its parent box. Shows a fallback when there is no
 * image URL or the image fails to load. The parent reserves the space.
 */
function ProductImage({ src, alt, loading = 'lazy' }) {
  const [failed, setFailed] = useState(false);

  if (src === undefined || failed) {
    return <div className={styles.fallback}>Image unavailable</div>;
  }

  return (
    <img
      className={styles.image}
      src={src}
      alt={alt}
      width="300"
      height="300"
      loading={loading}
      onError={() => setFailed(true)}
    />
  );
}

export default ProductImage;
