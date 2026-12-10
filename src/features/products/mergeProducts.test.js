import { describe, expect, it } from 'vitest';
import { mergeProducts } from './mergeProducts.js';

function makeProduct(id) {
  return {
    id,
    title: `Product ${id}`,
    price: id * 10,
    thumbnail: `https://cdn.dummyjson.com/${id}.webp`,
  };
}

describe('mergeProducts', () => {
  it('adds enrichment fields to the matching products by id', () => {
    const products = [makeProduct(1), makeProduct(2)];
    const enrichment = [
      { id: 1, rating: 4.5, stock: 10, brand: 'Brand A' },
      { id: 2, rating: 3.2, stock: 0, brand: 'Brand B' },
    ];

    expect(mergeProducts(products, enrichment)).toEqual([
      { ...makeProduct(1), rating: 4.5, stock: 10, brand: 'Brand A' },
      { ...makeProduct(2), rating: 3.2, stock: 0, brand: 'Brand B' },
    ]);
  });

  it('keeps the Phase 1 order when enrichment arrives in a different order', () => {
    const products = [makeProduct(3), makeProduct(1), makeProduct(2)];
    const enrichment = [
      { id: 1, brand: 'A' },
      { id: 2, brand: 'B' },
      { id: 3, brand: 'C' },
    ];

    const merged = mergeProducts(products, enrichment);

    expect(merged.map((product) => product.id)).toEqual([3, 1, 2]);
  });

  it('ignores enrichment for ids that are not in Phase 1', () => {
    const products = [makeProduct(1)];
    const enrichment = [{ id: 1, brand: 'A' }, { id: 99, brand: 'Unknown' }];

    const merged = mergeProducts(products, enrichment);

    expect(merged).toHaveLength(1);
    expect(merged.map((product) => product.id)).toEqual([1]);
  });

  it('keeps products that have no enrichment unchanged', () => {
    const products = [makeProduct(1), makeProduct(2)];
    const enrichment = [{ id: 1, brand: 'A' }];

    const merged = mergeProducts(products, enrichment);

    expect(merged[1]).toEqual(makeProduct(2));
    expect('brand' in merged[1]).toBe(false);
  });

  it('adds only the enrichment fields that are present', () => {
    const products = [makeProduct(1)];
    const enrichment = [{ id: 1, stock: 5 }];

    const merged = mergeProducts(products, enrichment);

    expect(merged[0]).toEqual({ ...makeProduct(1), stock: 5 });
    expect('rating' in merged[0]).toBe(false);
    expect('brand' in merged[0]).toBe(false);
  });

  it('never overwrites Phase 1 fields', () => {
    const products = [makeProduct(1)];
    const enrichment = [
      { id: 1, title: 'Other title', price: 999, thumbnail: 'https://other.example/x.webp', brand: 'A' },
    ];

    const merged = mergeProducts(products, enrichment);

    expect(merged[0]).toEqual({ ...makeProduct(1), brand: 'A' });
  });

  it('uses the first enrichment item when ids are duplicated, without introducing duplicates', () => {
    const products = [makeProduct(1), makeProduct(2)];
    const enrichment = [
      { id: 1, brand: 'First' },
      { id: 1, brand: 'Second' },
      { id: 2, brand: 'B' },
    ];

    const merged = mergeProducts(products, enrichment);

    expect(merged.map((product) => product.id)).toEqual([1, 2]);
    expect(merged[0].brand).toBe('First');
  });

  it('returns the Phase 1 products when there is no enrichment', () => {
    const products = [makeProduct(1), makeProduct(2)];

    expect(mergeProducts(products, [])).toEqual(products);
  });

  it('returns an empty list when there are no Phase 1 products', () => {
    expect(mergeProducts([], [{ id: 1, brand: 'A' }])).toEqual([]);
  });

  it('does not modify its inputs', () => {
    const products = [makeProduct(1)];
    const enrichment = [{ id: 1, brand: 'A' }];

    const merged = mergeProducts(products, enrichment);

    expect(products).toEqual([makeProduct(1)]);
    expect(enrichment).toEqual([{ id: 1, brand: 'A' }]);
    expect(merged).not.toBe(products);
    expect(merged[0]).not.toBe(products[0]);
  });
});
