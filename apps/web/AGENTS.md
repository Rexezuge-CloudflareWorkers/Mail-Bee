# apps/web

Vite + React dashboard. `src/App.tsx` is the composition root: kit `Unauthorized` gate, notice bar, account header, mailbox summary/filter strip and the mailbox list. The connect form lives in `ConnectMailboxModal` (opened on demand), mailbox cards in `MailboxCard` (one derived status and primary action per card, kit `ConfirmDeleteModal` for deletion, setup details collapsed behind a disclosure), the forwarding log in `ForwardedMessages` (subject/sender rows with cursor load-more), and status derivation/formatting helpers in `src/lib/mailboxState.ts` / `src/lib/format.ts`. API timestamps are unix seconds — format them through `lib/format`, never `new Date(ts)` directly.

Rules:

- The only `@mail-bee/*` import is `@mail-bee/contracts` (the wire types and endpoints); everything else is `@rexezuge/web` and local modules.
- Plain English strings, no i18n catalogues.
- `src/lib/api.ts` is the kit's `createContractClient` over the `/user` contract (same-origin, so the browser sends the `Origin` the worker's CSRF guard requires on a mutation); `useCurrentUser` is the kit's. Only a 401/403 from `/user/me` shows the sign-in gate; any other failure shows a retry.
- Do not add dependencies without updating `package.json` and the lockfile.
- `vite.config.ts` generates `apps/api/src/generated/spa-shell.ts` on build; `src/globals.css` keeps the `@source` line so kit component classes survive Tailwind's scan.
