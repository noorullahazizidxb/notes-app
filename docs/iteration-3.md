# Iteration 3: ranked improvements

Found by an independent review of the uncommitted work, the dependency audit, and runs in Chrome.

| # | Problem (evidence) | Change | Check |
|---|---------|--------|-------|
| 1 | Two tabs on one note: the second silently overwrote the first's newer text, and reverted its favourite | A save sends only what changed; text written in another tab is adopted, or kept beside yours as a copy | Tests; two tabs in Chrome |
| 2 | Work lost or leaked around sign-out: an autosave after sign-out reached the next account; the export could not restore unsent edits; old-version notes were not counted as unsent | Writes need an owner; the editor hands over its draft before the count; ownerless caches are cleared; exported edits get new ids | Tests; sign-out mid-typing in Chrome |
| 3 | Offline queue: deleting during a create brought the note back; one 500 blocked every later change; lost answers and remote favourites made false "conflicted copies"; large imports got 413 | Always queue the delete; a 500 only marks its own note; compare the text before calling it a conflict; batch imports by size | Tests |
| 4 | The server's account guard (`X-Notes-User`) was never sent; an offline sign-out could undo the next Google sign-in; a tab in the return path could leave the app | Send the header and end the session on mismatch; skip the deferred logout on return from Google; refuse control characters | Tests |
| 5 | `npm audit`: advisories in `zod` (reachable by any request body), `vite`, `source-map-js`, `markdown-it` | In-range updates. `sanitize-html` stays pinned (newer is ESM-only and broke the API on Vercel); its published bypasses are now tests against our allowlist | Tests; audit |
| 6 | A flood of addresses could reset an account's failed sign-in count; a NUL character failed every retry of a save | Evict per-account counters last; strip NUL | Tests |
| 7 | A delete was final | Undo on the "Note deleted" message; no migration | Tests; Chrome |
| 8 | 16 footer links were named differently from their visible text (axe) | Name them by their text | Test; axe |
| 9 | No theme switch in the header between 1024 and 1279 px | Show it from 1024 px | Chrome |
| 10 | Nothing ran the checks automatically | GitHub Actions workflow on Node 22 | Steps run locally |

## Already good, left alone

- Load on a throttled mobile profile (slow 4G, 4x CPU, gzip): LCP 1.7 s, layout shift 0.013 or less, about 300 kB.
- Service worker update from one release to the next: run in Chrome with two builds; no change needed.

## Suggestions that need a decision

- A recycle bin on the server (additive migration for all three providers). Undo only lasts a few seconds.
- React Router 7 and Prisma 7/8: the remaining advisories are fixed only in new major versions.
- Sign-in lock: 50 wrong passwords still lock an account's password sign-in for an hour. Softening it trades away guessing protection.
- MySQL only: 60,000 non-Latin characters exceed `TEXT`; the column would need `MEDIUMTEXT`.
- Password reset (needs an email provider).
