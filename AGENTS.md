# AGENTS.md

Notes app that queues edits through connection drops (an app-shell service worker lets a visited device reload while offline): React 18 + TypeScript (Vite, Tailwind 3, Zustand) with an API in `api/` (Prisma). Web on Vercel or Cloudflare Pages; the API also runs as a plain Node server on Render.

## Commands

```sh
npm install
npm run dev:api    # API on PORT (default 4000), reads .env
npm run dev        # web on http://localhost:3000, proxies /api to the API
npm run typecheck  # web and API; `npm run build` does NOT typecheck
npm run lint
npm test           # vitest; API tests use in-memory fakes, no database needed
npm run build
```

`prisma:generate`, `build:api` and `dev:api` rewrite `prisma/schema.prisma` for the provider chosen in env (`DB_SQLITE` / `DB_MYSQL` / `DB_POSTGRES`). The committed file is the SQLite one; do not commit a different one. A schema change needs all three `schema.*.prisma` files and a migration per provider.

## Structure

- `api/_lib/http.ts`: every route is wrapped in `handle()` (method and JSON checks, one error format). Throw `HttpError` for messages callers may see.
- `api/_lib/auth.ts`: session is the httpOnly cookie `notes_session`; `Authorization: Bearer` also works.
- `api/auth/google/*`: Google sign-in by server redirect (`index.ts` starts, `callback.ts` finishes; `?intent=link` connects Google to the signed-in account). It never links to an existing password account. `POST /api/auth/google { idToken }` serves clients that already hold an ID token.
- `functions/api/[[path]].ts`: Cloudflare Pages proxy to the API. `public/_headers` holds the security headers; the CSP is report-only and its script hashes are checked by `src/security/headers.test.ts`.
- `src/app/root.tsx`: all routes. `/` landing, `/login`, `/register`, then signed-in `/notes`, `/editor/:id?`, `/favorites`, `/settings`.
- `src/store/notesStore.ts`: every write applies locally, is queued in `pending`, then synced one request at a time. Do not call `notesApi` for note writes outside it. Persisted under `notes-storage`; `index.html` reads `theme` from it before React loads.
- Sync rules the tests hold in place: a save sends only changed fields; a 409 is a real conflict only if the server's text differs from the base and from what was sent; another tab's edit arrives through `adoptOtherTab`.
- `sanitize-html` is pinned: 2.18 and later pull in an ESM-only parser that broke `/api/notes` on Vercel. `api/_tests/hardening.test.ts` checks the published bypasses against our allowlist.
- `src/types/note.ts`: the `Note` shape. Changing it affects data already in users' browsers.

## Offline shell

`src/pwa/sw.js` is the worker template; the `app-shell-worker` plugin in `vite.config.ts` fills in the file list and writes `dist/sw.js` (production builds only). Pages are network-first, `/api` is never cached, and a new worker deliberately waits for tabs to close (no `skipWaiting`). To switch it off for users, ship a `sw.js` that calls `self.registration.unregister()`; deleting the file is not enough.

## Styling

- Dark mode is class-based. Colours are CSS variables in `src/index.css` mapped in `tailwind.config.js`; use them and the shared `.btn*`, `.field-*`, `.surface-card`, `.icon-btn` classes.
- Motion values come from `src/lib/motion/tokens.ts`.

## Editor

TipTap (`RichTextEditor.tsx`); content is stored as HTML. The API sanitises it, so a new editor extension needs its tags added to the allowlist in `api/_lib/notes.ts`. Tag rules live in `src/utils/tags.ts` and must match the API's.

## Quality bar (mandatory for every task, now and in future)

Deliver every change as the combined work of three specialists, each with 20+ years of experience:

- **Elite backend developer**: clear module boundaries, validation at every boundary (zod), typed errors, authn/authz checked server-side, safe migrations, no N+1 queries, rate limiting on auth, secrets only from environment variables, tests for behaviour.
- **Elite UX/UI designer**: clear hierarchy and user flows, consistent design tokens (colour, type, spacing, radius, motion), designed loading/empty/error/success states, responsive from 320px up, light and dark themes, WCAG 2.2 AA.
- **Elite front-end developer**: accessible semantic markup, reusable components, type safety, good Core Web Vitals, no layout shift, no hydration or console errors, reduced-motion support.

Before calling work done: typecheck, lint, tests and production build pass, and the changed screens have been checked in a real browser or device. Report what was verified and what was not. Never present unverified or placeholder work as finished.
