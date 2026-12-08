import type { DestinationMode, ProcessedMessageStatus } from '@mail-bee/shared/constants';
import {
  PROCESSED_MESSAGE_STATUS_ERROR,
  PROCESSED_MESSAGE_STATUS_PROCESSING,
  PROCESSED_MESSAGE_STATUS_SKIPPED,
  PROCESSED_MESSAGE_STATUS_SUMMARIZED,
} from '@mail-bee/shared/constants';
import type { ProcessedMessageInternal, TelegramOutcome } from '@mail-bee/shared/model';
import { TimestampUtil } from '@mail-bee/shared/utils';
import { BaseDAO } from '@rexezuge/d1';

const OUTCOME_COLUMNS: string = [
  'processed_message_id',
  'application_id',
  'provider_id',
  'provider_message_id',
  'status',
  'summary_sent_at',
  'error_message',
  'telegram_status',
  'telegram_error_message',
  'telegram_sent_at',
  'created_at',
  'updated_at',
].join(', ');

/**
 * The Telegram channel's outcome on the same per-message forwarding row.
 *
 * Split from `ProcessedMessageDAO` so the email path stays unchanged: the dedup
 * row is claimed once, then each channel writes only its own columns.
 */
class TelegramOutcomeDAO extends BaseDAO {
  public async get(applicationId: string, providerMessageId: string): Promise<TelegramOutcome | null> {
    const row: ProcessedMessageInternal | null = await this.first<ProcessedMessageInternal>(
      ` SELECT ${OUTCOME_COLUMNS} FROM processed_messages WHERE application_id = ? AND provider_message_id = ? LIMIT 1 `,
      [applicationId, providerMessageId],
    );
    return row?.telegram_status ?? null;
  }

  /**
   * `status` keeps its old meaning ("forwarded" when summarized). With both
   * channels configured, one channel's success cannot hide the other's failure:
   * the overall status only recovers in Telegram-only mode, where Telegram is
   * the sole destination. Channel-specific failures always live in
   * `telegram_error_message` so the log can show both.
   */
  public async mark(
    applicationId: string,
    providerMessageId: string,
    outcome: TelegramOutcome,
    reason: string | null,
    destinationMode: DestinationMode,
  ): Promise<boolean> {
    const row: ProcessedMessageInternal | null = await this.first<ProcessedMessageInternal>(
      ` SELECT ${OUTCOME_COLUMNS} FROM processed_messages WHERE application_id = ? AND provider_message_id = ? LIMIT 1 `,
      [applicationId, providerMessageId],
    );
    if (!row || row.telegram_status === 'sent') return false;

    const now: number = TimestampUtil.getCurrentUnixTimestampInSeconds();
    const telegramError: string | null = outcome === 'sent' ? null : `telegram:${reason ?? 'unknown'}`.slice(0, 1024);
    let status: ProcessedMessageStatus = row.status;
    let errorMessage: string | null = row.error_message;

    if (outcome === 'sent') {
      if (destinationMode === 'telegram' || row.status === PROCESSED_MESSAGE_STATUS_PROCESSING) {
        status = PROCESSED_MESSAGE_STATUS_SUMMARIZED;
        errorMessage = null;
      }
    } else if (destinationMode === 'telegram' || row.status === PROCESSED_MESSAGE_STATUS_PROCESSING) {
      status = outcome === 'skipped' ? PROCESSED_MESSAGE_STATUS_SKIPPED : PROCESSED_MESSAGE_STATUS_ERROR;
      errorMessage = telegramError;
    } else if (row.status === PROCESSED_MESSAGE_STATUS_ERROR && telegramError && !row.error_message?.includes(telegramError)) {
      errorMessage = `${row.error_message ?? ''}${row.error_message ? '; ' : ''}${telegramError}`.slice(0, 1024);
    }

    const summarySentAt: number | null =
      status === PROCESSED_MESSAGE_STATUS_SUMMARIZED ? (row.summary_sent_at ?? now) : row.summary_sent_at;
    await this.run(
      ` UPDATE processed_messages SET status = ?, summary_sent_at = ?, error_message = ?, telegram_status = ?, telegram_error_message = ?, telegram_sent_at = ?, updated_at = ? WHERE application_id = ? AND provider_message_id = ? `,
      [
        status,
        summarySentAt,
        errorMessage,
        outcome,
        telegramError,
        outcome === 'sent' ? now : row.telegram_sent_at,
        now,
        applicationId,
        providerMessageId,
      ],
    );
    return true;
  }
}

export { TelegramOutcomeDAO };
