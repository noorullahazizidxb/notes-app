# Modernize 2026-12: plan and decisions

## Starting point
- React 18 + Vite SPA, API handlers in `api/` (Vercel functions, also served by `api/node-server.ts` on Render), Prisma.
- Google sign-in already exists as a server redirect flow and is configured in production.

## Decisions
- **Google:** keep the live redirect flow (coordinator's work order, 2026-12-26). `POST /api/auth/google { idToken }` also exists for non-browser clients. No web build variable is needed.
- **Linking:** never automatic for an account with a password. The owner signs in with the password and connects Google from Settings (same redirect flow, `?intent=link`).
- **Session:** httpOnly, SameSite=Lax cookie. Responses keep `{ token, user }` for non-browser clients. Old stored tokens are swapped for the cookie on first load.
- **Offline:** every write applies locally first, is queued per field, then synced. The queue survives reloads and belongs to one account.
- **Conflicts:** a text change carries the version it was based on; if the server has moved on, the local text is kept as a copy.
- **Upgrade:** a cache written by the old app is backed up, then reconciled with the server before anything is replaced.
- **Schema:** unchanged, so no migration is needed.

## Work order items
| ID | Item | State at merge |
|---|---|---|
| P0-1 | Autosave erases typing, moves cursor | partly: verify with a test |
| P0-2 | Leaving the editor mishandles the pending save | partly: add visibilitychange, beforeunload, untouched draft |
| P0-3 | Offline changes destroyed | partly: add backoff, three-way sign-out choice |
| P0-4 | Expired session looks offline | partly: message and return path |
| P0-5 | Tags block saving | partly: one shared normaliser, NFC, server normalises |
| P0-6 | Half-typed and returning hashtags | partly: explain why a chip in the text cannot be removed |
| P0-7 | Google account takeover | redo on the redirect flow |
| P0-8 | Public JWT secret fallback | partly: fail at start-up, length and example value |
| P0-9 | Sanitiser removes formatting | partly: links, rel, protocol-relative, round-trip test |
| P1-1 | Auth hardening | partly: 6th bad login in a minute |
| P1-2 | Raw errors | partly: `field` |
| P1-3 | Two devices overwrite | open |
| P1-4 | Failure state and retry | open |
| P1-5 | Loading and not-found | partly: skeleton, no flash |
| P1-6 | "Untitled note" typed into title | open |
| P1-7 | Search matches markup | done; memoise |
| P1-8 | Import | open |
| P1-9 | Return after sign-in, field errors | partly |
| P1-10 | CSP and frame protection | open |
| P2-1 | Navbar at 768px | open |
| P2-2 | Overflow at 320px | partly: verify all routes |
| P2-3 | Notes below the fold | partly |
| P2-4 | Status contrast and visibility | open |
| P2-5 | Long titles cut | open |
| P2-6 | Writing ergonomics | partly |
| P2-7 | Widget semantics | done; keyboard pass |
| P2-8 | "Offline-first" copy | open |
| P3-1 | Forms wait for animation chunk | open |
| P3-2 | Drawer shadow | done |
| P3-3 | Route loading replaces main | open |

## From the independent review
Legacy cache loss on upgrade (critical), whole-note PATCH from a stale tab, writes after sign-out reaching the next account, in-flight work surviving another tab's account switch, spoofable rate-limit address, stuck sign-out prompt, hung requests, inconsistent sync status, 500-note import cap, focus not returned from dialogs, no visible focus on title and editor.

## Verification
Typecheck, lint, tests, build, `build:api`, then browser checks against PostgreSQL on port 5444 (web 4400, API 4401) at 320, 768, 1024 and 1440px in both themes.

## UI conventions reused
`.btn*`, `.field-*`, `.surface-card`, `.icon-btn`, theme tokens in `index.css`, motion tokens in `lib/motion/tokens.ts`, `EmptyPanel`, `Seo`, lucide icons.
