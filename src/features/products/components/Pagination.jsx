import styles from './Pagination.module.css';

/**
 * Previous / Next buttons and the current page number.
 * totalPages is null until the first successful Phase 1 response.
 */
function Pagination({ page, totalPages, onPageChange }) {
  const isTotalKnown = totalPages !== null;
  const hasPrevious = isTotalKnown && totalPages > 0 && page > 1;
  const hasNext = isTotalKnown && page < totalPages;

  return (
    <nav className={styles.pagination} aria-label="Pagination">
      <button
        className={styles.button}
        type="button"
        disabled={!hasPrevious}
        onClick={() => onPageChange(page - 1)}
      >
        Previous
      </button>

      <p className={styles.current}>
        {isTotalKnown && totalPages > 0 ? `Page ${page} of ${totalPages}` : `Page ${page}`}
      </p>

      <button
        className={styles.button}
        type="button"
        disabled={!hasNext}
        onClick={() => onPageChange(page + 1)}
      >
        Next
      </button>
    </nav>
  );
}

export default Pagination;
