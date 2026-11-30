import { DEFAULT_PRUNE_BATCH_SIZE, DEFAULT_PRUNE_MAX_BATCHES } from '@rexezuge/runtime';
import { OAuth2AuthorizationSessionDAO } from '@mail-bee/backend-data/dao';
import { createD1SessionEnv } from '@mail-bee/backend-data/utils';
import { MailBeeScheduledTask } from './MailBeeScheduledTask';
import type { TaskEnv, TaskRunSummary } from './MailBeeScheduledTask';

/**
 * Drops expired or consumed OAuth2 authorization sessions.
 *
 * Not a kit `AbstractPruningTask`: a session expires by its own
 * `expires_at` / `consumed_at` markers rather than a retention window, and the
 * kit's retention is validated as a positive number of days. The batch loop uses
 * the kit's batch size and cap, so one run stays bounded and the next tick
 * continues where this one stopped.
 */
class OAuth2SessionPruningTask extends MailBeeScheduledTask<OAuth2SessionPruningTaskEnv> {
  protected async handleScheduledTask(
    _event: ScheduledController,
    env: OAuth2SessionPruningTaskEnv,
    _ctx: ExecutionContext,
  ): Promise<TaskRunSummary> {
    const dao = new OAuth2AuthorizationSessionDAO(createD1SessionEnv(env).DB);
    let total = 0;
    for (let batch = 0; batch < DEFAULT_PRUNE_MAX_BATCHES; batch++) {
      const deleted: number = await dao.deleteExpiredSessions(DEFAULT_PRUNE_BATCH_SIZE);
      total += deleted;
      if (deleted < DEFAULT_PRUNE_BATCH_SIZE) break;
    }
    return { itemsProcessed: total, itemsFailed: 0, summary: `Deleted ${total} rows` };
  }
}

interface OAuth2SessionPruningTaskEnv extends TaskEnv {
  DB: D1Database;
}

export { OAuth2SessionPruningTask };
