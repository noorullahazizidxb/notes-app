import { describe, expect, it } from 'vitest';
import { DEVMINDS_PRODUCTS, productLogoSrc } from './devminds-products';

/** Canonical order from the DevMinds brand kit (brand-kit/products.json). */
const KIT_SLUGS = [
  'portfolio',
  'noor',
  'ourworks',
  'marketplace',
  'jobs',
  'notes',
  'budget-manager',
  'date-converter',
  'restaurant-maps',
  'ai-meta-cleaner',
  'kinetic',
  'freelanceos',
  'viralmatrix',
  'careerforge',
  'talabat',
  'calc',
];

describe('DEVMINDS_PRODUCTS registry', () => {
  it('equals the 16 brand-kit products, in kit order', () => {
    expect(DEVMINDS_PRODUCTS.map((p) => p.slug)).toEqual(KIT_SLUGS);
  });

  it('uses absolute https root URLs', () => {
    for (const p of DEVMINDS_PRODUCTS) expect(p.url).toMatch(/^https:\/\/[a-z0-9.-]+\/$/);
  });

  it('keeps the restaurant maps domain spelling', () => {
    expect(DEVMINDS_PRODUCTS.find((p) => p.slug === 'restaurant-maps')?.url).toBe('https://resturant-maps.devminds.net/');
  });

  it('builds themed logo paths', () => {
    expect(productLogoSrc('notes', 'dark')).toBe('/brand/products/notes-dark.svg');
    expect(productLogoSrc('budget-manager', 'icon-light')).toBe('/brand/products/budget-manager-icon-light.svg');
  });
});
