import type { DestinationMode } from '@mail-bee/shared/constants';
import type { TelegramCredentials, TelegramDestination, TelegramDestinationRow } from '@mail-bee/shared/model';
import { TimestampUtil } from '@mail-bee/shared/utils';
import { EncryptedDAO } from '@rexezuge/d1';
import type { D1Result } from '@rexezuge/d1';
import { userScopeSql } from './userScope';
import type { UserScope, UserScopeSql } from './userScope';

/**
 * One encrypted Telegram bot credential per mailbox.
 *
 * The token is sealed with the account master key on the way in and opened only
 * inside the delivery step. Nothing public method returns contains it.
 */
class TelegramDestinationDAO extends EncryptedDAO {
  public async getByApplication(applicationId: string): Promise<TelegramDestination | null> {
    const row: TelegramDestinationRow | null = await this.first<TelegramDestinationRow>(
      'SELECT application_id, chat_id, bot_username, encrypted_bot_token, bot_token_iv, last_delivered_at, last_error, consecutive_failures, created_at, updated_at FROM telegram_destinations WHERE application_id = ? LIMIT 1',
      [applicationId],
    );
    return row ? this.toPublic(row) : null;
  }

  public async getByApplicationForUser(applicationId: string, scope: UserScope): Promise<TelegramDestination | null> {
    const where: UserScopeSql = userScopeSql(scope, 'ca');
    const row: TelegramDestinationRow | null = await this.first<TelegramDestinationRow>(
      `SELECT td.application_id, td.chat_id, td.bot_username, td.encrypted_bot_token, td.bot_token_iv, td.last_delivered_at, td.last_error, td.consecutive_failures, td.created_at, td.updated_at FROM telegram_destinations td JOIN connected_applications ca ON ca.application_id = td.application_id WHERE td.application_id = ? AND ${where.clause} LIMIT 1`,
      [applicationId, ...where.bindings],
    );
    return row ? this.toPublic(row) : null;
  }

  public async getCredentials(applicationId: string): Promise<TelegramCredentials | null> {
    const row: TelegramDestinationRow | null = await this.first<TelegramDestinationRow>(
      'SELECT application_id, chat_id, bot_username, encrypted_bot_token, bot_token_iv, last_delivered_at, last_error, consecutive_failures, created_at, updated_at FROM telegram_destinations WHERE application_id = ? LIMIT 1',
      [applicationId],
    );
    if (!row) return null;
    return {
      chatId: row.chat_id,
      botToken: await this.open({ ciphertext: row.encrypted_bot_token, iv: row.bot_token_iv }),
      botUsername: row.bot_username,
    };
  }

  public async upsert(applicationId: string, chatId: string, botToken: string, botUsername: string): Promise<TelegramDestination> {
    const now: number = TimestampUtil.getCurrentUnixTimestampInSeconds();
    const encrypted = await this.seal(botToken);
    await this.run(
      ` INSERT INTO telegram_destinations (application_id, chat_id, bot_username, encrypted_bot_token, bot_token_iv, last_delivered_at, last_error, consecutive_failures, created_at, updated_at) VALUES (?, ?, ?, ?, ?, NULL, NULL, 0, ?, ?) ON CONFLICT(application_id) DO UPDATE SET chat_id = excluded.chat_id, bot_username = excluded.bot_username, encrypted_bot_token = excluded.encrypted_bot_token, bot_token_iv = excluded.bot_token_iv, last_error = NULL, consecutive_failures = 0, updated_at = excluded.updated_at `,
      [applicationId, chatId, botUsername, encrypted.ciphertext, encrypted.iv, now, now],
    );
    const row: TelegramDestination | null = await this.getByApplication(applicationId);
    if (!row) throw new Error('Failed to load Telegram destination after save.');
    return row;
  }

  /**
   * The ownership predicate and the write are the same statement, so a caller
   * who does not own the mailbox cannot change its forwarding destination.
   */
  public async setForwardingDestinationForUser(
    applicationId: string,
    scope: UserScope,
    destinationMode: DestinationMode,
  ): Promise<boolean> {
    const where: UserScopeSql = userScopeSql(scope);
    const result: D1Result = await this.run(
      ` UPDATE connected_applications SET forwarding_destination = ?, updated_at = ? WHERE application_id = ? AND ${where.clause} `,
      [destinationMode, TimestampUtil.getCurrentUnixTimestampInSeconds(), applicationId, ...where.bindings],
    );
    return ((result.meta as { changes?: number })?.changes ?? 0) > 0;
  }

  /**
   * Keeps the sealed token when only the destination chat changes.
   */
  public async updateChat(applicationId: string, chatId: string): Promise<void> {
    await this.run('UPDATE telegram_destinations SET chat_id = ?, updated_at = ? WHERE application_id = ?', [
      chatId,
      TimestampUtil.getCurrentUnixTimestampInSeconds(),
      applicationId,
    ]);
  }

  public async recordDelivery(applicationId: string, ok: boolean, errorCode: string | null): Promise<void> {
    const now: number = TimestampUtil.getCurrentUnixTimestampInSeconds();
    await this.run(
      ` UPDATE telegram_destinations SET last_delivered_at = CASE WHEN ? THEN ? ELSE last_delivered_at END, last_error = ?, consecutive_failures = CASE WHEN ? THEN 0 ELSE consecutive_failures + 1 END, updated_at = ? WHERE application_id = ? `,
      [ok ? 1 : 0, now, ok ? null : (errorCode ?? 'unknown').slice(0, 1024), ok ? 1 : 0, now, applicationId],
    );
  }

  private toPublic(row: TelegramDestinationRow): TelegramDestination {
    return {
      applicationId: row.application_id,
      chatId: row.chat_id,
      botUsername: row.bot_username,
      configured: true,
      lastDeliveredAt: row.last_delivered_at ?? null,
      lastError: row.last_error ?? null,
      consecutiveFailures: row.consecutive_failures ?? 0,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }
}

export { TelegramDestinationDAO };
