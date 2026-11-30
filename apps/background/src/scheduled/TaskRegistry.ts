import { TaskRegistry } from '@rexezuge/runtime';
import { OAuth2AccessTokenRefreshTask } from './OAuth2AccessTokenRefreshTask';
import { OAuth2SessionPruningTask } from './OAuth2SessionPruningTask';
import { ProcessedMessagePruningTask } from './ProcessedMessagePruningTask';
import { SubscriptionRenewalTask } from './SubscriptionRenewalTask';

/**
 * Mail-Bee's cron surface is deliberately small: keep OAuth tokens and mailbox
 * subscriptions alive (phase 1), then prune the forwarding log (phase 2).
 *
 * A fresh registry per run: a task holds its active DB only for one invocation,
 * and the Durable Object can receive several cron requests.
 */
function createTaskRegistry(): TaskRegistry {
  return new TaskRegistry()
    .register(1, new OAuth2AccessTokenRefreshTask())
    .register(1, new SubscriptionRenewalTask())
    .register(2, new OAuth2SessionPruningTask())
    .register(2, new ProcessedMessagePruningTask());
}

export { createTaskRegistry };
