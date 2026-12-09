const priceFormatter = new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' });

/** Formats a price in Canadian dollars, e.g. 1200 → "$1,200.00". */
export function formatPrice(price) {
  return priceFormatter.format(price);
}
