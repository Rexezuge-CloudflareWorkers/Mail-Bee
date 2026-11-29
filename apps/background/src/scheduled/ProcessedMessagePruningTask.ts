import { AbstractPruningTask } from '@rexezuge/runtime';
import type { PruningTarget } from '@rexezuge/runtime';
import type { TaskLogger } from '@rexezuge/runtime';
import { PROCESSED_MESSAGE_STATUS_SKIPPED, PROCESSED_MESSAGE_STATUS_SUMMARIZED } from '@mail-bee/shared/constants';
import { ProcessedMessageDAO } from '@mail-bee/backend-data/dao';
import { createD1SessionEnv } from '@mail-bee/backend-data/utils';
import { ConfigurationManager } from '@mail-bee/backend-runtime/config';
import { tokenSafeTaskLogger } from './MailBeeScheduledTask';
import type { TaskEnv } from './MailBeeScheduledTask';

/**
 * Prunes the forwarding log once a finished row is older than the retention
 * window. Only terminal rows (summarized / skipped) are deleted.
 */
class ProcessedMessagePruningTask extends AbstractPruningTask<ProcessedMessagePruningTaskEnv> {
  protected retentionDays(env: ProcessedMessagePruningTaskEnv): number {
    return ConfigurationManager.getProcessedMessageRetentionDays(env);
  }

  protected createTarget(env: ProcessedMessagePruningTaskEnv): PruningTarget {
    const dao = new ProcessedMessageDAO(createD1SessionEnv(env).DB);
    return {
      deleteOlderThan: (cutoff: number, limit: number): Promise<number> =>
        dao.deleteOlderThan(cutoff, [PROCESSED_MESSAGE_STATUS_SUMMARIZED, PROCESSED_MESSAGE_STATUS_SKIPPED], limit),
    };
  }

  protected override logger(): TaskLogger {
    return tokenSafeTaskLogger;
  }
}

interface ProcessedMessagePruningTaskEnv extends TaskEnv {
  DB: D1Database;
  PROCESSED_MESSAGE_RETENTION_DAYS?: string;
}

export { ProcessedMessagePruningTask };
