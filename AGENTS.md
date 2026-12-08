# AGENTS.md

Mail-Bee is a Cloudflare Workers product. A signed-in Cloudflare Access user registers their own Gmail/Outlook OAuth client, starts monitoring that mailbox, and every new message is forwarded to the user's sign-in address through the `EMAIL` send binding, with its body and attachments byte-for-byte intact.

## Commands

```bash
pnpm install
pnpm run checks
pnpm run build
cp apps/api/wrangler.template.jsonc wrangler.jsonc   # gitignored; the template's paths are root-relative
pnpm exec wrangler dev
```

Plain `pnpm` is canonical. `pnpm run checks` runs typecheck (workspaces, scripts, Pages functions), lint, god-files, format, migration lock, SPA shell verification and both test suites. Run `pnpm run build` first — a fresh clone has only an empty SPA-shell stub. All checks must pass before committing.

## Import direction

```
Layer 0: shared, contracts               — no @mail-bee/* deps (contracts is zod + the contract kit only)
Layer 1: backend-runtime                 → shared only
Layer 2: backend-data, provider-clients  → shared only
Layer 3: backend-services                → layers 0–2
Layer 5: apps/background                 → layers 0–3
         apps/api                        → layers 0–3 + background + contracts (backend-data as types only)
         apps/web                        → contracts only
```

Enforced by `defineRepoLintConfig` from the layers in `.rexezuge.jsonc` (read by `eslint.config.mjs`).

## Composition

Per-request DI: `createRequestScope(env)` and `scope.get(Tokens.X)` from `@mail-bee/backend-services/composition`. Do not construct services with `new Service(env)` inside routes; background workers may construct them directly. `RequestScopeEnv` and `SCOPE_ENV_COVERAGE` make a missing binding a typecheck error.

## Identity

`users.id` is the account key. `users.email` is the frozen anchor used by `*_email` columns; `users.current_email` is the sign-in address. **Email forwarding defaults to `current_email`**, not `provider_email` (the monitored mailbox). Each mailbox can instead forward to Telegram or to both channels; that per-mailbox mode lives in `connected_applications.forwarding_destination` and the encrypted bot credential in `telegram_destinations`. Routes pass `AccountIdentity`, never a bare address.

## The kit

`@rexezuge/*` is pinned to one version through the `catalog:` in `pnpm-workspace.yaml` (never `overrides`, never a range in a manifest). It provides the error taxonomy, the D1 `BaseDAO` / `EncryptedDAO` / `BackgroundTaskRunDAO`, the API kernel (`createApiApp`, `accessAuth`, the request guards, contracts), the worker bases, the cron Durable Object, the pruning and scheduled-task Template Methods, the email-events dispatcher, identity helpers, the SPA kit and the `rexezuge` CLI. `@rexezuge/*` must stay inside Vite's pipeline (`noExternal`) because the worker bases extend classes from `cloudflare:workers`.

- Cron: `CronTasksWorker` extends the kit's `CronTasksDurableObject` and names `createTaskRegistry()`; tasks extend `MailBeeScheduledTask` (run record, token-safe logging) or the kit's `AbstractPruningTask`. Do not reintroduce a local copy of either Template Method.
- Queue: `EmailEventsDispatcherWorker` extends the kit's `EmailEventsDispatcher` and names the workflow binding.
- Encrypted columns: `EncryptedDAO.seal` / `open` and `encryptSecret` / `decryptSecret`. The stored `{ ciphertext, iv }` pair is the format the previous local code wrote (`test/encrypted-columns.test.ts` decrypts a fixture it produced). The salted email-action envelope uses `encryptSecretSalted` / `decryptSecretSalted` with the stored info string `mail-otter-email-action-v1` (the same test decrypts a fixture the previous local adapter produced).
- API: `createApiApp` in `apps/api/src/workers/MailBeeWorker.ts`; endpoints are `@mail-bee/contracts`, registered with `registerContract` and called by the SPA with `createContractClient`.

`pnpm exec rexezuge doctor` scores the repo against the family conventions and must stay at 100.

## SDK conventions

This repo follows the family SDK: [design charter](https://github.com/Rexezuge-CloudflareWorkers/SDK/blob/main/docs/design-charter.md) and [conventions](https://github.com/Rexezuge-CloudflareWorkers/SDK/blob/main/docs/conventions.md). `.rexezuge.jsonc` is the manifest (features, layers, coverage floor); CI/CD are thin callers of the SDK's reusable workflows, and the deploy-only extra (the `SEND_FROM` guard in `scripts/deploy/`) is the `pre-deploy` input of `continuous-deployment.yml`. `// TODO(sdk): …` marks a workaround for an SDK gap. Known offenders over the god-file limit are listed in `scripts/god-files.allowlist.json`; it shrinks, it does not grow.

## Product rules

- OAuth credentials are user-supplied and encrypted with `AES_ENCRYPTION_KEY_SECRET`; never log them or put them in vars.
- Webhook endpoints are public but validate a per-subscription secret / `clientState`; they are deliberately not rate-limited.
- Forwarding uses the legacy `EmailMessage` API. The body is preserved byte-for-byte, but the top-level headers must be rebuilt: Email Sending requires MIME `From` to equal the envelope sender, rejects `Received`, and requires a `Message-ID`. Keep `SEND_FROM` on an onboarded domain and enforce the 25 MiB limit.
- Free-plan recipients must be verified destination addresses; surface `E_RECIPIENT_PLAN_RESTRICTED` in the forwarding log rather than retrying forever.
- Telegram destinations are user-supplied (bot token + chat ID), sealed with `AES_ENCRYPTION_KEY_SECRET`, and verified with `getChat` before saving. Telegram receives a plain-text header + excerpt capped at 4096 characters; the email channel keeps the byte-for-byte MIME. Email and Telegram are separate durable workflow steps with independent per-channel outcome markers, so retrying one never re-sends the other.

## Index

| Area                     | Guide                                 |
| ------------------------ | ------------------------------------- |
| API routes, auth         | `apps/api/AGENTS.md`                  |
| Background workers, cron | `apps/background/AGENTS.md`           |
| Web SPA                  | `apps/web/AGENTS.md`                  |
| DAOs, schema             | `packages/backend-data/AGENTS.md`     |
| Services, forwarding     | `packages/backend-services/AGENTS.md` |
| Bindings, wrangler       | `docs/agents/runtime/AGENTS.md`       |
| Tests                    | `docs/agents/testing/AGENTS.md`       |
