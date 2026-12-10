import { Link, useLocation, useParams } from 'react-router';
import ProductImage from './components/ProductImage.jsx';
import { formatPrice } from './formatPrice.js';
import styles from './ProductDetailsPage.module.css';
import { parseIntegerParam, productIdSchema } from './productSchema.js';
import { useProductDetails } from './useProductDetails.js';

const dateFormatter = new Intl.DateTimeFormat('en-CA', { dateStyle: 'medium' });

function ProductDetailsPage() {
  // Route "/products/:id": the id is always a string, so it is validated here.
  const { id: rawId } = useParams();
  const id = parseIntegerParam(rawId, productIdSchema);

  // Listing page sent by the product card link; missing when the URL was
  // opened directly, so the link falls back to page 1.
  const location = useLocation();
  const fromPage = location.state?.fromPage;
  const backTo = Number.isSafeInteger(fromPage) && fromPage > 1 ? `/products?page=${fromPage}` : '/products';

  return (
    <main className={styles.page}>
      <Link className={styles.back} to={backTo}>
        <span aria-hidden="true">← </span>Back to Products
      </Link>

      {/* The key gives each product id its own instance: React Router keeps
          this page mounted when only the id changes, so without it a result
          stored for an earlier visit (A -> B -> A) could be shown again. */}
      <ProductDetailsContent key={rawId} id={id} />
    </main>
  );
}

/** Loading, not-found, error and success states for one product id. */
function ProductDetailsContent({ id }) {
  const { status, product, retry } = useProductDetails(id);

  return (
    <>
      {status === 'loading' && (
        <p className={styles.message} role="status">
          Loading product…
        </p>
      )}

      {status === 'notFound' && (
        <div className={styles.message}>
          <h1>Product not found</h1>
          <p>This product does not exist or is no longer available.</p>
        </div>
      )}

      {status === 'error' && (
        <div className={`${styles.message} ${styles.error}`} role="alert">
          <p>We couldn’t load this product.</p>
          <button className={styles.button} type="button" onClick={retry}>
            Try again
          </button>
        </div>
      )}

      {status === 'success' && <ProductDetails product={product} />}
    </>
  );
}

function ProductDetails({ product }) {
  // The thumbnail is used when images is missing or empty.
  const images =
    product.images !== undefined && product.images.length > 0
      ? product.images
      : product.thumbnail !== undefined
        ? [product.thumbnail]
        : [];

  const stock =
    product.stock === undefined ? undefined : product.stock > 0 ? `${product.stock} in stock` : 'Out of stock';
  const dimensions =
    product.dimensions === undefined
      ? undefined
      : `${product.dimensions.width} × ${product.dimensions.height} × ${product.dimensions.depth}`;

  const overview = [
    ['Brand', product.brand],
    ['Category', product.category],
    ['Rating', product.rating === undefined ? undefined : `${product.rating} out of 5`],
    ['Stock', stock],
    ['Availability', product.availabilityStatus],
  ];
  const specifications = [
    ['SKU', product.sku],
    ['Weight', product.weight],
    ['Dimensions', dimensions],
    ['Tags', product.tags?.join(', ')],
  ];
  const shipping = [
    ['Shipping', product.shippingInformation],
    ['Warranty', product.warrantyInformation],
    ['Return policy', product.returnPolicy],
    ['Minimum order quantity', product.minimumOrderQuantity],
  ];

  return (
    <article>
      <section className={styles.overview} aria-labelledby="product-title">
        <div className={styles.gallery}>
          {images.length === 0 && (
            <div className={styles.imageBox}>
              <ProductImage src={undefined} alt="" />
            </div>
          )}
          {images.map((src, index) => (
            // URL plus index: unique even if the API repeats an image URL.
            <div className={styles.imageBox} key={`${index}-${src}`}>
              <ProductImage src={src} alt={`${product.title}, image ${index + 1}`} loading="eager" />
            </div>
          ))}
        </div>

        <div>
          <h1 id="product-title" className={styles.title}>
            {product.title}
          </h1>
          <p className={styles.price}>
            {formatPrice(product.price)}
            {product.discountPercentage !== undefined && (
              <span className={styles.discount}>{product.discountPercentage}% off</span>
            )}
          </p>
          {product.description !== undefined && <p>{product.description}</p>}
          <DetailsList items={overview} />
        </div>
      </section>

      <DetailsSection title="Specifications" items={specifications} />
      <DetailsSection title="Shipping and policies" items={shipping} />

      {product.reviews !== undefined && product.reviews.length > 0 && (
        <section className={styles.section}>
          <h2>Customer reviews</h2>
          <ul className={styles.reviews}>
            {product.reviews.map((review, index) => (
              // Reviews have no id; the list never reorders, so the index is a stable key.
              <li className={styles.review} key={index}>
                <p className={styles.reviewMeta}>
                  {review.reviewerName !== undefined && <strong>{review.reviewerName}</strong>}
                  {review.rating !== undefined && <span>{review.rating} out of 5</span>}
                  {review.date !== undefined && <span>{dateFormatter.format(new Date(review.date))}</span>}
                </p>
                {review.comment !== undefined && <p>{review.comment}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </article>
  );
}

/** A titled section of label/value pairs, hidden when no value is available. */
function DetailsSection({ title, items }) {
  if (items.every(([, value]) => value === undefined)) {
    return null;
  }
  return (
    <section className={styles.section}>
      <h2>{title}</h2>
      <DetailsList items={items} />
    </section>
  );
}

/** Label/value pairs; pairs without a value are skipped. */
function DetailsList({ items }) {
  const available = items.filter(([, value]) => value !== undefined);
  if (available.length === 0) {
    return null;
  }
  return (
    <dl className={styles.list}>
      {available.map(([label, value]) => (
        <div className={styles.row} key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export default ProductDetailsPage;
