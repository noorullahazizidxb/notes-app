/**
 * Single source of truth for the DevMinds product family, mirrored verbatim (same order)
 * from the DevMinds brand kit (brand-kit/products.json). Kept as static data so the footer
 * never depends on a network request. Logo widths are the intrinsic widths of the
 * 32px-tall SVGs in /brand/products, used for width/height attributes to prevent CLS.
 */
export type ProductSlug =
  | "portfolio"
  | "noor"
  | "ourworks"
  | "marketplace"
  | "jobs"
  | "notes"
  | "budget-manager"
  | "date-converter"
  | "restaurant-maps"
  | "ai-meta-cleaner"
  | "kinetic"
  | "freelanceos"
  | "viralmatrix"
  | "careerforge"
  | "talabat"
  | "calc";

export type LogoVariant = "light" | "dark" | "icon-light" | "icon-dark";

export interface DevmindsProduct {
  slug: ProductSlug;
  name: string;
  url: string;
  /** Short card descriptor (one line). */
  descriptor: string;
  /** Longer description for structured data. */
  description: string;
  /** schema.org applicationCategory; null for non-app sites. */
  category: string | null;
  logoWidths: Record<LogoVariant, number>;
}

export const LOGO_HEIGHT = 32;

export const DEVMINDS_PRODUCTS: readonly DevmindsProduct[] = [
  { slug: "portfolio", name: "DevMinds Portfolio & CMS", url: "https://devminds.net/", descriptor: "Digital product studio", description: "Noorullah Azizi's DevMinds portfolio (v1/v2/v3) with its headless CMS.", category: null, logoWidths: { light: 97.8, dark: 115.87, "icon-light": 38.05, "icon-dark": 38.1 } },
  { slug: "noor", name: "Noor — Senior Software Engineer", url: "https://noor.devminds.net/", descriptor: "3D engineering portfolio", description: "Senior software engineer and system architect portfolio with 3D, case studies and motion.", category: null, logoWidths: { light: 129.49, dark: 162.61, "icon-light": 34.02, "icon-dark": 34 } },
  { slug: "ourworks", name: "DevMinds Works", url: "https://ourworks.devminds.net/", descriptor: "Case studies & shipped work", description: "Showcase of DevMinds projects: web platforms, mobile apps and products.", category: "WebApplication", logoWidths: { light: 319.64, dark: 296.52, "icon-light": 28.67, "icon-dark": 26.58 } },
  { slug: "marketplace", name: "DevMinds Marketplace", url: "https://marketplace.devminds.net/", descriptor: "Buy, sell & rent online", description: "Buy, sell and rent across Afghanistan with moderated listings, search and notifications.", category: "ShoppingApplication", logoWidths: { light: 128.37, dark: 204.82, "icon-light": 29.5, "icon-dark": 29.44 } },
  { slug: "jobs", name: "DevMinds Jobs", url: "https://jobs.devminds.net/", descriptor: "Jobs, companies & hiring", description: "Kaaryabi jobs platform: search jobs, explore companies and hire professional services.", category: "BusinessApplication", logoWidths: { light: 128.79, dark: 161.85, "icon-light": 38.51, "icon-dark": 38.49 } },
  { slug: "notes", name: "DevMinds Notes", url: "https://notes.devminds.net/", descriptor: "Free note-taking app", description: "Free online note taking with rich text, tags, favorites, instant search and sync.", category: "ProductivityApplication", logoWidths: { light: 130.75, dark: 169.96, "icon-light": 35.91, "icon-dark": 35.88 } },
  { slug: "budget-manager", name: "DevMinds Budget App", url: "https://budget-manager.devminds.net/", descriptor: "Budget planning & tracking", description: "Free budget planner: allocate a budget across categories, log expenses and track utilization.", category: "FinanceApplication", logoWidths: { light: 413.83, dark: 382.57, "icon-light": 28.67, "icon-dark": 26.58 } },
  { slug: "date-converter", name: "DevMinds Date Converter", url: "https://date-converter.devminds.net/", descriptor: "Every calendar, one moment.", description: "Convert between Gregorian, Solar Hijri, Islamic Hijri and Chinese lunar calendars.", category: "UtilitiesApplication", logoWidths: { light: 400.89, dark: 372.5, "icon-light": 32, "icon-dark": 32 } },
  { slug: "restaurant-maps", name: "Restaurant Maps", url: "https://resturant-maps.devminds.net/", descriptor: "Find restaurants on a map", description: "Discover restaurants, menus and services nearby with reviews and Google Maps directions.", category: "TravelApplication", logoWidths: { light: 410.26, dark: 381.4, "icon-light": 25.52, "icon-dark": 25.58 } },
  { slug: "ai-meta-cleaner", name: "AI Meta Cleaner", url: "https://ai-meta-cleaner.devminds.net/", descriptor: "Image metadata scrubber", description: "100% client-side inspector and remover for EXIF, XMP, IPTC, C2PA and AI prompt metadata.", category: "SecurityApplication", logoWidths: { light: 148.4, dark: 227.11, "icon-light": 32.07, "icon-dark": 32.07 } },
  { slug: "kinetic", name: "KineticAI", url: "https://kinetic.devminds.net/", descriptor: "AI fitness & form coach", description: "AI fitness coach: workout split generator, multimodal meal scans and real-time form coaching.", category: "HealthApplication", logoWidths: { light: 126.64, dark: 182.62, "icon-light": 28.1, "icon-dark": 28.13 } },
  { slug: "freelanceos", name: "FreelanceOS", url: "https://freelanceos.devminds.net/", descriptor: "Contracts, receipts & scope", description: "AI freelancer workspace: contract generator, receipt OCR and scope-creep shield.", category: "BusinessApplication", logoWidths: { light: 129.22, dark: 206.03, "icon-light": 25.36, "icon-dark": 25.43 } },
  { slug: "viralmatrix", name: "ViralMatrix AI", url: "https://viralmatrix.devminds.net/", descriptor: "Videos to vertical shorts", description: "Turn long-form videos into viral hooks, threads and 9:16 vertical shorts.", category: "MultimediaApplication", logoWidths: { light: 128.77, dark: 195.13, "icon-light": 32.32, "icon-dark": 32.32 } },
  { slug: "careerforge", name: "CareerForge AI", url: "https://careerforge.devminds.net/", descriptor: "AI resume builder", description: "Executive resume builder with ATS keyword optimization and a job application copilot.", category: "BusinessApplication", logoWidths: { light: 131.18, dark: 207.7, "icon-light": 34.23, "icon-dark": 34.15 } },
  { slug: "talabat", name: "Talabat Clone", url: "https://talabatclone.vercel.app/", descriptor: "Food delivery UI demo", description: "Food delivery UI inspired by Talabat with runtime themes, restaurants and menus.", category: "ShoppingApplication", logoWidths: { light: 137.7, dark: 215.08, "icon-light": 39.75, "icon-dark": 40.13 } },
  { slug: "calc", name: "Basic Calculator", url: "https://calc-seven-rho.vercel.app/", descriptor: "Simple online calculator", description: "Fast, accessible basic calculator with light and dark themes.", category: "UtilitiesApplication", logoWidths: { light: 126.64, dark: 190.36, "icon-light": 26.9, "icon-dark": 26.95 } },
];

export function productLogoSrc(slug: ProductSlug, variant: LogoVariant): string {
  return `/brand/products/${slug}-${variant}.svg`;
}
