# Iteration 2: ranked improvements

Found by running the app (320 / 768 / 1440 px, light and dark), axe, a scripted keyboard walk and the build output.

| # | Problem | Change | Check |
|---|---------|--------|-------|
| 1 | A reload (or cold start) while offline shows the browser error page, although notes are on the device | App-shell service worker generated at build. Pages are network-first, so online users always get the newest build; a new worker waits for tabs to close, so it never removes files a running tab needs. `/api` is never cached | Unit tests for the worker; reload offline in Chrome |
| 2 | Closing the delete or sign-out dialog drops keyboard focus to the top of the page | Focus returns to the control that opened it; after a delete it goes to the next note | Tests; keyboard walk |
| 3 | "New note" leaves focus on the navbar button; the title is 6 tabs away | A new note focuses the title; quick capture with a title focuses the body | Tests; keyboard walk |
| 4 | Changing page by keyboard or screen reader does not move focus | Focus moves to the main region on section change, without stealing it from the editor | Keyboard walk |
| 5 | The formatting toolbar is 11 tab stops between title and text | ARIA toolbar pattern: one tab stop, arrow keys, Home and End | Test; keyboard walk |
| 6 | The account menu stays open after focus has left it | Close when focus leaves | Test; keyboard walk |
| 7 | Search and tag filtering change the list silently for screen readers | Announce the number of notes shown | Test |
| 8 | The nav says "Dashboard", every page says "Notes" | Rename the nav item to "Notes" | Screenshot |
| 9 | Favorites jumps from h1 to h3 (axe `heading-order`) | Add the missing h2 | axe |
| 10 | `@bprogress/react` and `NavigationProvider` are loaded but nothing uses them | Remove both | Build size |
| 11 | Error monitoring with session replay is in the first-load bundle | Load it as its own chunk, only when a DSN is configured | Build size |
| 12 | The installed app's splash is cream and a different blue from the app | Manifest colours match the theme tokens | Read the manifest |

## Suggestions, not built

- Undo for delete (needs a server-side bin to be safe across devices).
- Self-service password reset (needs an email provider).
- Offline sign-in for a brand-new device is not possible; the worker only helps a device that has visited before.
