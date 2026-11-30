# packages/backend-data

D1 DAOs and encryption. `migrations/0001_initial.sql` is the fresh-install schema; `migrations/migrations.lock.json` is verified in CI. Never edit an applied migration — add a new one and lock it with `pnpm run migrations:lock` (`rexezuge migrations lock`). `background_task_runs` keeps its `application_id REFERENCES connected_applications ON DELETE CASCADE` clause; the kit's `BackgroundTaskRunDAO` runs on it unchanged (same columns and indexes), so no migration was added for it.

DAOs are sql-first via `@rexezuge/d1`'s `BaseDAO` (`run/first/all(sql, [args])`). Ownership predicates come from `userScope(scope, alias)` in `dao/userScope.ts`; always scope reads and writes by the account, not by the address supplied by the caller.

Credentials are sealed with AES-GCM through the kit (`EncryptedDAO.seal` / `open`, `encryptSecret` / `decryptSecret`) using the master key from `AES_ENCRYPTION_KEY_SECRET`; the stored `{ ciphertext, iv }` columns are what the previous local code wrote. `EmailActionDAO` uses `encryptSecretSalted` / `decryptSecretSalted` (HKDF info `mail-otter-email-action-v1`, part of the stored format). Never return decrypted secrets from an API response; `ConnectedApplicationMetadata` intentionally excludes `credentials`.

`ForwardingService` uses `ProcessedMessageDAO.tryStart` for deduplication and `markSummarized`/`markSkipped`/`markError` for outcomes. The status name `summarized` is retained from Mail-Otter's schema and means "forwarded" in Mail-Bee's UI.
