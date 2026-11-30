# apps/background

A library of worker classes bundled into the API Worker by `apps/api/src/index.ts`.

- `EmailEventsDispatcherWorker` — queue consumer on the kit's `EmailEventsDispatcher`; creates deterministic Workflow instances (`emw_` + sha256 of queue and message id) from queued notifications and acks/retries the batch.
- `EmailProcessingWorkflow` — the forwarding pipeline: resolve mailbox, list new Gmail ids from history (or use the Outlook message id), fetch raw MIME, dedup, send, advance history. Each forward is a durable step with retries.
- `OAuth2TokenRefreshWorker` — Durable Object doing serialized token exchange and refresh; writes the access-token cache.
- `CronTasksWorker` — the kit's `CronTasksDurableObject`: one run at a time (`already_running`), a wedged run expires after 15 minutes, phases run in order and a failed task neither stops its phase-mates nor the next phase.
- `scheduled/TaskRegistry.ts` — Mail-Bee's cron surface: token refresh and subscription renewal (phase 1), session and forwarding-log pruning (phase 2). Do not re-add AI/action/IMAP tasks. Tasks extend `scheduled/MailBeeScheduledTask.ts` (binds the run-record DAO, routes logs through `logTokenAdjacentError`, redacts `describeFailure`) or the kit's `AbstractPruningTask` (forwarding-log pruning); a failing task rethrows so the run is reported as failed after every phase has settled.

Workflow and cron errors that handle credentials must go through `logTokenAdjacentError`: log the classification, never the caught error, which may carry a bearer token or message body. Persist the failure in `processed_messages` or `oauth2_access_token_refresh_status` instead.
