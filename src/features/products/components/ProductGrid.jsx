import ProductCard from './ProductCard.jsx';
import styles from './ProductGrid.module.css';

function ProductGrid({ products, enrichmentStatus, page }) {
  return (
    <ul className={styles.grid}>
      {products.map((product) => (
        <li key={product.id}>
          <ProductCard product={product} enrichmentStatus={enrichmentStatus} page={page} />
        </li>
      ))}
    </ul>
  );
}

export default ProductGrid;
