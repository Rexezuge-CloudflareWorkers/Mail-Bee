import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NonRetryableError, RetryableError } from '@rexezuge/errors';
import { HttpFetchError, StubHttpClient } from '@mail-bee/provider-clients';

const {
  mockGetCredentials,
  mockRecordDelivery,
  mockGetTelegramOutcome,
  mockMarkTelegramOutcome,
  mockRecordHeaders,
  mockGetRaw,
  mockGetToken,
} = vi.hoisted(() => ({
  mockGetCredentials: vi.fn(),
  mockRecordDelivery: vi.fn(),
  mockGetTelegramOutcome: vi.fn(),
  mockMarkTelegramOutcome: vi.fn(),
  mockRecordHeaders: vi.fn(),
  mockGetRaw: vi.fn(),
  mockGetToken: vi.fn(),
}));

vi.mock('@mail-bee/backend-data/dao', () => ({
  TelegramDestinationDAO: vi.fn(function () {
    return { getCredentials: mockGetCredentials, recordDelivery: mockRecordDelivery };
  }),
  TelegramOutcomeDAO: vi.fn(function () {
    return { get: mockGetTelegramOutcome, mark: mockMarkTelegramOutcome };
  }),
  ProcessedMessageDAO: vi.fn(function () {
    return { recordHeaders: mockRecordHeaders };
  }),
}));
vi.mock('@mail-bee/provider-clients/gmail', () => ({
  GmailProviderUtil: { getRawMessage: mockGetRaw, isMessageNotFoundError: vi.fn(() => false) },
}));
vi.mock('@mail-bee/provider-clients/outlook', () => ({
  OutlookProviderUtil: { getRawMessage: vi.fn(), isMessageNotFoundError: vi.fn(() => false) },
}));
vi.mock('@mail-bee/backend-services/oauth2/OAuth2AccessTokenService', () => ({
  OAuth2AccessTokenService: vi.fn(function () {
    return { getAccessToken: mockGetToken };
  }),
}));

import { TelegramForwarding } from '@mail-bee/backend-services/forwarding';
import type { ResolvedForwarding } from '@mail-bee/backend-services/forwarding';

const application = {
  applicationId: '11111111-1111-4111-8111-111111111111',
  userEmail: 'anchor@example.com',
  providerEmail: 'inbox@example.com',
  providerId: 'google-gmail' as const,
  status: 'connected' as const,
  connectionMethod: 'oauth2' as const,
};

const resolved: ResolvedForwarding = {
  application: application as never,
  recipient: 'current@example.com',
  destinationMode: 'telegram',
};

function makeService(client: StubHttpClient) {
  return new TelegramForwarding({ DB: {}, AES_ENCRYPTION_KEY_SECRET: { get: async () => 'key' }, OAUTH2_TOKEN_CACHE: {} } as never, {
    client,
  });
}

describe('TelegramForwarding', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetCredentials.mockResolvedValue({ chatId: '-100123456789', botToken: '123456789:token', botUsername: 'mailbee_bot' });
    mockGetTelegramOutcome.mockResolvedValue(null);
    mockMarkTelegramOutcome.mockResolvedValue(true);
    mockGetToken.mockResolvedValue('access-token');
    mockGetRaw.mockResolvedValue(['Subject: Hello', 'From: sender@example.com', '', 'Telegram body'].join('\r\n'));
  });

  it('sends the formatted excerpt to the chat and records the outcome', async () => {
    const client = new StubHttpClient().queueJson({ ok: true, result: { message_id: 1 } });
    expect(await makeService(client).deliver(resolved, 'msg-1')).toBe('sent');

    const { url, init } = client.calls[0];
    expect(url).toContain('sendMessage');
    const body = JSON.parse(String(init?.body)) as { chat_id: string; text: string; disable_web_page_preview: boolean };
    expect(body.chat_id).toBe('-100123456789');
    expect(body.text).toContain('Subject: Hello');
    expect(body.text).toContain('Telegram body');
    expect(body.disable_web_page_preview).toBe(true);
    expect(mockMarkTelegramOutcome).toHaveBeenCalledWith(application.applicationId, 'msg-1', 'sent', null, 'telegram');
    expect(mockRecordDelivery).toHaveBeenCalledWith(application.applicationId, true, null);
    // A Telegram-only mailbox never fetches in the email step, so the log
    // label is recorded here instead.
    expect(mockRecordHeaders).toHaveBeenCalledWith(application.applicationId, 'msg-1', {
      subject: 'Hello',
      sender: 'sender@example.com',
    });
  });

  it('treats a rate limit as retryable and records the code', async () => {
    const client = new StubHttpClient().queueError(new HttpFetchError(429, 'Too Many Requests', 'retry after 30'));
    await expect(makeService(client).deliver(resolved, 'msg-2')).rejects.toBeInstanceOf(RetryableError);
    expect(mockMarkTelegramOutcome).toHaveBeenCalledWith(
      application.applicationId,
      'msg-2',
      'failed',
      'send:E_TELEGRAM_RATE_LIMITED',
      'telegram',
    );
    expect(mockRecordDelivery).toHaveBeenCalledWith(application.applicationId, false, 'E_TELEGRAM_RATE_LIMITED');
  });

  it('treats a bad request as permanent', async () => {
    const client = new StubHttpClient().queueError(new HttpFetchError(400, 'Bad Request', 'chat not found'));
    await expect(makeService(client).deliver(resolved, 'msg-3')).rejects.toBeInstanceOf(NonRetryableError);
    expect(mockMarkTelegramOutcome).toHaveBeenCalledWith(
      application.applicationId,
      'msg-3',
      'failed',
      'send:E_TELEGRAM_HTTP_400',
      'telegram',
    );
  });

  it('does not resend a message already delivered to Telegram', async () => {
    mockGetTelegramOutcome.mockResolvedValue('sent');
    const client = new StubHttpClient();
    expect(await makeService(client).deliver(resolved, 'msg-4')).toBe('duplicate');
    expect(client.calls).toHaveLength(0);
  });

  it('does nothing when the mailbox only forwards email', async () => {
    const client = new StubHttpClient();
    expect(await makeService(client).deliver({ ...resolved, destinationMode: 'email' }, 'msg-5')).toBe('duplicate');
    expect(client.calls).toHaveLength(0);
    expect(mockGetCredentials).not.toHaveBeenCalled();
  });
});
