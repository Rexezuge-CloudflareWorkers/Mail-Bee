import { FetchHttpClient, HttpFetchError } from '../http/HttpClient';
import type { IHttpClient } from '../http/HttpClient';

/**
 * The small slice of the Telegram Bot API Mail-Bee needs. All calls are POSTs
 * with a JSON body (the Bot API accepts POST for every method), so one helper
 * covers verification and delivery.
 *
 * Errors deliberately carry only a code and an HTTP status. Telegram's
 * `description` can quote the bot token or the message text, so it is never
 * interpolated into a log line or a database column.
 */
const TELEGRAM_API_BASE = 'https://api.telegram.org/bot';

class TelegramApiError extends Error {
  public readonly code: string;
  public readonly status: number | undefined;
  public readonly retryable: boolean;

  constructor(message: string, code: string, status: number | undefined, retryable: boolean) {
    super(message);
    this.name = 'TelegramApiError';
    this.code = code;
    this.status = status;
    this.retryable = retryable;
  }

  public static fromHttp(error: HttpFetchError): TelegramApiError {
    const retryable: boolean = error.status === 429 || error.status >= 500;
    const code: string = error.status === 429 ? 'E_TELEGRAM_RATE_LIMITED' : `E_TELEGRAM_HTTP_${error.status}`;
    return new TelegramApiError('Telegram Bot API request failed.', code, error.status, retryable);
  }
}

function apiUrl(token: string, method: string): string {
  return `${TELEGRAM_API_BASE}${token}/${method}`;
}

async function call<T>(client: IHttpClient, token: string, method: string, body: Record<string, unknown>): Promise<T> {
  let response: unknown;
  try {
    response = await client.fetchJson(apiUrl(token, method), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch (error: unknown) {
    if (error instanceof HttpFetchError) throw TelegramApiError.fromHttp(error);
    throw error;
  }
  if (!isRecord(response) || response.ok !== true) {
    // A 200 with `ok: false` is a permanent request error (bad chat, bad token,
    // bad text). The description is not copied: it is token-adjacent.
    throw new TelegramApiError('Telegram Bot API refused the request.', 'E_TELEGRAM_API', 400, false);
  }
  return response.result as T;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

interface TelegramBotProfile {
  id: number;
  username: string;
}

interface TelegramChat {
  id: number | string;
  type?: string;
}

interface TelegramSentMessage {
  message_id: number;
}

async function getMe(token: string, client: IHttpClient = new FetchHttpClient()): Promise<TelegramBotProfile> {
  return call<TelegramBotProfile>(client, token, 'getMe', {});
}

async function getChat(token: string, chatId: string, client: IHttpClient = new FetchHttpClient()): Promise<TelegramChat> {
  return call<TelegramChat>(client, token, 'getChat', { chat_id: chatId });
}

async function sendMessage(
  token: string,
  chatId: string,
  text: string,
  client: IHttpClient = new FetchHttpClient(),
): Promise<TelegramSentMessage> {
  return call<TelegramSentMessage>(client, token, 'sendMessage', {
    chat_id: chatId,
    text,
    disable_web_page_preview: true,
  });
}

export { TelegramApiError, getChat, getMe, sendMessage };
export type { TelegramBotProfile, TelegramChat, TelegramSentMessage };
