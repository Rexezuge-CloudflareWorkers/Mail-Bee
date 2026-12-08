import type { ProcessedMessageDAO } from '@mail-bee/backend-data/dao';
import { logTokenAdjacentError } from '@mail-bee/shared/utils';
import { ProviderApiNonRetryableError, ProviderApiRetryableError } from '@rexezuge/errors';
import { extractMessageHeaders } from './ForwardedMime';

type ForwardingStage = 'fetch' | 'send' | 'record';

/**
 * Writes the outcome of a delivery attempt without ever re-sending a message.
 *
 * Kept separate from `ForwardingService` so the email path stays under the
 * repo's file limit and so every channel can reuse the same classification.
 */
class ForwardingOutcomeRecorder {
  constructor(private readonly dao: ProcessedMessageDAO) {}

  public async forwarded(applicationId: string, providerMessageId: string): Promise<void> {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        await this.dao.markSummarized(applicationId, providerMessageId);
        return;
      } catch {
        // Retry the write once; the send itself must not run again.
      }
    }
    logTokenAdjacentError('error', '[Forwarding] message sent but recording the outcome failed', {
      applicationId,
      providerMessageId,
      stage: 'record',
    });
  }

  /**
   * Persists the original Subject/From for the forwarding log. Purely a
   * readability nicety: a failed write is logged by classification only (the
   * values themselves are mailbox contents) and never surfaces, so it cannot
   * turn a delivered message into a retry — or a second send.
   */
  public async headers(applicationId: string, providerMessageId: string, raw: string): Promise<void> {
    const headers = extractMessageHeaders(raw);
    if (!headers.subject && !headers.sender) return;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        await this.dao.recordHeaders(applicationId, providerMessageId, headers);
        return;
      } catch {
        // Retry the write once; the send itself must not run again.
      }
    }
    logTokenAdjacentError('error', '[Forwarding] failed to record message headers for the log', {
      applicationId,
      providerMessageId,
      stage: 'record',
    });
  }

  public async skipped(applicationId: string, providerMessageId: string, reason: string): Promise<void> {
    await this.record(applicationId, providerMessageId, () => this.dao.markSkipped(applicationId, providerMessageId, reason));
  }

  public async failure(applicationId: string, providerMessageId: string, stage: ForwardingStage, error: unknown): Promise<void> {
    await this.record(applicationId, providerMessageId, () =>
      this.dao.markError(applicationId, providerMessageId, ForwardingOutcomeRecorder.failureReason(stage, error)),
    );
  }

  private async record(applicationId: string, providerMessageId: string, write: () => Promise<void>): Promise<void> {
    try {
      await write();
    } catch {
      // A failed status write must not mask the original failure (or replace a
      // retryable classification with a database error).
      logTokenAdjacentError('error', '[Forwarding] failed to record forwarding outcome', {
        applicationId,
        providerMessageId,
      });
    }
  }

  /**
   * A machine-readable reason stored in `processed_messages.error_message`.
   * Never the caught message: provider errors can carry mailbox contents.
   */
  private static failureReason(stage: ForwardingStage, error: unknown): string {
    const reason: string = errorCode(error) ?? providerStatus(error)?.toString() ?? errorName(error);
    return `${stage}:${reason || 'unknown'}`;
  }
}

function errorCode(error: unknown): string | undefined {
  const code = (error as { code?: unknown })?.code;
  return typeof code === 'string' && code ? code : undefined;
}

/**
 * Only provider errors carry a meaningful HTTP status. The base error classes
 * default to 400/502, which must not be logged as an upstream status.
 */
function providerStatus(error: unknown): number | undefined {
  if (error instanceof ProviderApiNonRetryableError || error instanceof ProviderApiRetryableError) {
    const status = (error as { status?: unknown }).status;
    return typeof status === 'number' ? status : undefined;
  }
  return undefined;
}

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : typeof error;
}

export { ForwardingOutcomeRecorder, errorCode, errorName, providerStatus };
