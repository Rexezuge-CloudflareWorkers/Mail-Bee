import type { DestinationMode } from '../constants';

/**
 * What the SPA may see about a mailbox's Telegram destination. The bot token is
 * secret and is never part of this shape.
 */
interface TelegramDestination {
  applicationId: string;
  chatId: string;
  botUsername: string;
  configured: boolean;
  lastDeliveredAt: number | null;
  lastError: string | null;
  consecutiveFailures: number;
  createdAt: number;
  updatedAt: number;
}

interface TelegramDestinationRow {
  application_id: string;
  chat_id: string;
  bot_username: string;
  encrypted_bot_token: string;
  bot_token_iv: string;
  last_delivered_at: number | null;
  last_error: string | null;
  consecutive_failures: number;
  created_at: number;
  updated_at: number;
}

interface TelegramCredentials {
  chatId: string;
  botToken: string;
  botUsername: string;
}

interface MailboxDestination {
  applicationId: string;
  destinationMode: DestinationMode;
  telegram: TelegramDestination | null;
}

type TelegramOutcome = 'sent' | 'failed' | 'skipped';

export type { MailboxDestination, TelegramCredentials, TelegramDestination, TelegramDestinationRow, TelegramOutcome };
