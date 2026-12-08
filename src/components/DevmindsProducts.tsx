import "./devminds-products.css";

import type { CSSProperties } from "react";
import { m } from "framer-motion";
import { LIFT, PRESS, SPRING } from "../lib/motion/tokens";
import { DEVMINDS_PRODUCTS, LOGO_HEIGHT, productLogoSrc, type DevmindsProduct, type LogoVariant, type ProductSlug } from "../seo/devminds-products";

/** The section is always exactly this many rows; columns are derived so a new product never adds a third row. */
export const PRODUCT_ROWS = 2;
export const PRODUCT_COLUMNS = Math.ceil(DEVMINDS_PRODUCTS.length / PRODUCT_ROWS);

/** Consumed by the desktop grid in devminds-products.css. */
const gridStyle = { "--dmp-columns": PRODUCT_COLUMNS } as CSSProperties;

interface DevmindsProductsProps {
  /** The product this app is; its tile is marked aria-current="page". */
  current: ProductSlug;
}

function Icon({ product, variant }: { product: DevmindsProduct; variant: Extract<LogoVariant, "icon-light" | "icon-dark"> }) {
  // Both theme variants are rendered and toggled by the `.dark` class in CSS, so the right
  // colour shows on first paint; lazy-loading means the hidden one is never downloaded.
  return (
    <img
      className={`dmp-icon dmp-icon--${variant}`}
      src={productLogoSrc(product.slug, variant)}
      alt=""
      width={product.logoWidths[variant]}
      height={LOGO_HEIGHT}
      loading="lazy"
      decoding="async"
    />
  );
}

function Tile({ product, isCurrent }: { product: DevmindsProduct; isCurrent: boolean }) {
  // Other products open in a new tab (the existing footer convention, so the reader keeps
  // their notes open); the current app's tile stays in the same tab.
  const external = isCurrent ? {} : { target: "_blank", rel: "noopener" };
  const label = `${product.name}: ${product.descriptor}${isCurrent ? "" : " (opens in new tab)"}`;
  return (
    <m.a
      className="dmp-tile"
      href={product.url}
      aria-label={label}
      aria-current={isCurrent ? "page" : undefined}
      whileHover={LIFT}
      whileTap={PRESS}
      transition={SPRING.gentle}
      {...external}
    >
      <span className="dmp-well" aria-hidden="true">
        <Icon product={product} variant="icon-light" />
        <Icon product={product} variant="icon-dark" />
      </span>
      <span className="dmp-name">{product.name}</span>
      <span className="dmp-desc">{product.descriptor}</span>
    </m.a>
  );
}

/**
 * "More from DevMinds" footer section: every DevMinds product in exactly two rows —
 * an even grid on desktop, a two-row horizontally scrolling track below 1024px.
 */
export function DevmindsProducts({ current }: DevmindsProductsProps) {
  return (
    <nav className="dmp" aria-labelledby="dmp-title">
      <h2 id="dmp-title" className="dmp-title font-display">More from DevMinds</h2>
      {/* The scroller hosts the edge-fade overlay, which must not clip the track's focus ring. */}
      <div className="dmp-scroller">
        {/* Focusable so keyboard users can scroll the track with arrow keys on small screens. */}
        <ul className="dmp-track" style={gridStyle} tabIndex={0} aria-labelledby="dmp-title">
          {DEVMINDS_PRODUCTS.map((product) => (
            <li key={product.slug} className="dmp-item">
              <Tile product={product} isCurrent={product.slug === current} />
            </li>
          ))}
        </ul>
      </div>
    </nav>
  );
}
