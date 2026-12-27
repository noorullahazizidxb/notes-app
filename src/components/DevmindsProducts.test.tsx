import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DEVMINDS_PRODUCTS, productLogoSrc } from '../seo/devminds-products';
import { DevmindsProducts, PRODUCT_COLUMNS, PRODUCT_ROWS } from './DevmindsProducts';

const html = renderToStaticMarkup(<DevmindsProducts current="notes" />);
const hrefs = [...html.matchAll(/<a [^>]*href="([^"]+)"/g)].map((match) => match[1]);

describe('DevmindsProducts footer', () => {
  it('renders one linked tile per product, in data order', () => {
    expect(hrefs).toEqual(DEVMINDS_PRODUCTS.map((p) => p.url));
  });

  it('lays all 16 products out as exactly 2 rows of 8 on desktop', () => {
    expect(PRODUCT_ROWS).toBe(2);
    expect(PRODUCT_COLUMNS).toBe(8);
    expect(PRODUCT_COLUMNS * PRODUCT_ROWS).toBe(DEVMINDS_PRODUCTS.length);
    expect(html).toContain('--dmp-columns:8');
  });

  it('marks only the current app with aria-current and keeps it in the same tab', () => {
    const current = html.match(/<a [^>]*aria-current="page"[^>]*>/g) ?? [];
    expect(current).toHaveLength(1);
    expect(current[0]).toContain('href="https://notes.devminds.net/"');
    expect(current[0]).not.toContain('target=');
    expect(html.match(/target="_blank" rel="noopener"/g)).toHaveLength(DEVMINDS_PRODUCTS.length - 1);
  });

  it('sizes every icon up front and lazy-loads it', () => {
    const imgs = html.match(/<img [^>]*>/g) ?? [];
    expect(imgs).toHaveLength(DEVMINDS_PRODUCTS.length * 2);
    for (const img of imgs) expect(img).toMatch(/width="[\d.]+" height="32" loading="lazy" decoding="async"/);
  });

  it('ships both theme icons for every product in public/', () => {
    for (const { slug } of DEVMINDS_PRODUCTS) {
      for (const variant of ['icon-light', 'icon-dark'] as const) {
        expect(existsSync(resolve('public', `.${productLogoSrc(slug, variant)}`))).toBe(true);
      }
    }
  });

  // Voice control activates a link by the words on screen, so no aria-label may replace them.
  it('names each link by the text it shows, then says it opens in a new tab', () => {
    const links = html.match(/<a [\s\S]*?<\/a>/g) ?? [];
    expect(links).toHaveLength(DEVMINDS_PRODUCTS.length);
    for (const link of links) {
      expect(link).not.toContain('aria-label');
      expect(link.includes('(opens in new tab)')).toBe(link.includes('target="_blank"'));
    }
  });
});
