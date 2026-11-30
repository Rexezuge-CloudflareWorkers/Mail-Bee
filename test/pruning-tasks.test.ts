import { createMemoryD1 } from '@rexezuge/testing';
import { DEFAULT_PRUNE_BATCH_SIZE, DEFAULT_PRUNE_MAX_BATCHES } from '@rexezuge/runtime';
import type { ExecutionContextLike, ScheduledControllerLike } from '@rexezuge/runtime';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OAuth2SessionPruningTask, ProcessedMessagePruningTask } from '@mail-bee/background/scheduled';

/**
 * The two retention tasks over the kit's `AbstractPruningTask` and a recording D1:
 * the SQL each batch prepares, the cutoff it binds and where the run stops.
 */
const event: ScheduledControllerLike = { cron: '*/10 * * * *', scheduledTime: 0, noRetry: () => {} };
const ctx: ExecutionContextLike = { waitUntil: () => {}, passThroughOnException: () => {} };

function sessionDb(): { DB: D1Database; db: ReturnType<typeof createMemoryD1> } {
  const db = createMemoryD1();
  return { DB: Object.assign(db.asD1<D1Database>(), { withSession: () => db.asD1() }), db };
}

describe('ProcessedMessagePruningTask', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(1_800_000_000_000);
  });

  it('deletes only finished rows older than the retention window, in one bounded batch', async () => {
    const { DB, db } = sessionDb();
    db.when('DELETE FROM processed_messages', { changes: 3 });

    await new ProcessedMessagePruningTask().handle(event, { DB, PROCESSED_MESSAGE_RETENTION_DAYS: '7' }, ctx);

    const [call] = db.callsMatching('DELETE FROM processed_messages');
    const cutoff = 1_800_000_000 - 7 * 86_400;
    expect(call.params).toEqual([cutoff, 'summarized', 'skipped', DEFAULT_PRUNE_BATCH_SIZE]);
    expect(call.sql).toContain('status IN (?, ?)');
    expect(db.callsMatching('DELETE FROM processed_messages')).toHaveLength(1);
  });

  it('stops at the batch cap when the backlog never drains', async () => {
    const { DB, db } = sessionDb();
    db.when('DELETE FROM processed_messages', { changes: DEFAULT_PRUNE_BATCH_SIZE });

    await new ProcessedMessagePruningTask().handle(event, { DB }, ctx);

    expect(db.callsMatching('DELETE FROM processed_messages')).toHaveLength(DEFAULT_PRUNE_MAX_BATCHES);
  });
});

describe('OAuth2SessionPruningTask', () => {
  it('drains expired and consumed sessions and stops on a short batch', async () => {
    const { DB, db } = sessionDb();
    db.when('DELETE FROM oauth2_authorization_sessions', { changes: 2 });

    await new OAuth2SessionPruningTask().handle(event, { DB }, ctx);

    const calls = db.callsMatching('DELETE FROM oauth2_authorization_sessions');
    expect(calls).toHaveLength(1);
    expect(calls[0].sql).toContain('consumed_at IS NOT NULL');
    expect(calls[0].params[1]).toBe(DEFAULT_PRUNE_BATCH_SIZE);
  });

  it('is bounded by the batch cap', async () => {
    const { DB, db } = sessionDb();
    db.when('DELETE FROM oauth2_authorization_sessions', { changes: DEFAULT_PRUNE_BATCH_SIZE });

    await new OAuth2SessionPruningTask().handle(event, { DB }, ctx);

    expect(db.callsMatching('DELETE FROM oauth2_authorization_sessions')).toHaveLength(DEFAULT_PRUNE_MAX_BATCHES);
  });
});
