import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BadRequestError } from '@rexezuge/errors';
import { HttpFetchError, StubHttpClient } from '@mail-bee/provider-clients';

const BOT_TOKEN = '123456789:AAxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx';
const APP_ID = '11111111-1111-4111-8111-111111111111';

const { mockGetByIdForUser, mockSetForwardingDestinationForUser, mockGetByApplicationForUser, mockUpsert, mockUpdateChat } = vi.hoisted(
  () => ({
    mockGetByIdForUser: vi.fn(),
    mockSetForwardingDestinationForUser: vi.fn(),
    mockGetByApplicationForUser: vi.fn(),
    mockUpsert: vi.fn(),
    mockUpdateChat: vi.fn(),
  }),
);

vi.mock('@mail-bee/backend-data/dao', () => ({
  ConnectedApplicationDAO: vi.fn(function () {
    return { getByIdForUser: mockGetByIdForUser };
  }),
  TelegramDestinationDAO: vi.fn(function () {
    return {
      setForwardingDestinationForUser: mockSetForwardingDestinationForUser,
      getByApplicationForUser: mockGetByApplicationForUser,
      getCredentials: vi.fn(),
      upsert: mockUpsert,
      updateChat: mockUpdateChat,
      recordDelivery: vi.fn(),
    };
  }),
}));

import { TelegramDestinationService } from '@mail-bee/backend-services/telegram';

const scope = { id: 'user-1', anchorEmail: 'alice@example.com' };
const destination = {
  applicationId: APP_ID,
  chatId: '-100123456789',
  botUsername: 'mailbee_bot',
  configured: true,
  lastDeliveredAt: null,
  lastError: null,
  consecutiveFailures: 0,
  createdAt: 1,
  updatedAt: 1,
};

function makeService(client: StubHttpClient) {
  return new TelegramDestinationService({ DB: {}, AES_ENCRYPTION_KEY_SECRET: { get: async () => 'key' } } as never, { client });
}

describe('TelegramDestinationService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetByIdForUser.mockResolvedValue({ applicationId: APP_ID, forwardingDestination: 'email' });
    mockSetForwardingDestinationForUser.mockResolvedValue(true);
    mockGetByApplicationForUser.mockResolvedValue(null);
    mockUpsert.mockResolvedValue(destination);
  });

  it('returns the mailbox mode and public destination without a token', async () => {
    mockGetByApplicationForUser.mockResolvedValue(destination);
    const result = await makeService(new StubHttpClient()).get(scope, APP_ID);
    expect(result).toMatchObject({ applicationId: APP_ID, destinationMode: 'email', telegram: destination });
    expect(JSON.stringify(result)).not.toContain(BOT_TOKEN);
  });

  it('verifies the bot token and chat, seals the token, then saves the mode', async () => {
    const client = new StubHttpClient()
      .queueJson({ ok: true, result: { id: -100_123_456_789 } })
      .queueJson({ ok: true, result: { id: 1, username: 'mailbee_bot' } });
    const result = await makeService(client).save(scope, {
      applicationId: APP_ID,
      destinationMode: 'both',
      chatId: '-100123456789',
      botToken: BOT_TOKEN,
    });

    expect(client.calls).toHaveLength(2);
    expect(client.calls[0].url).toContain('getChat');
    expect(JSON.stringify(client.calls[0].init?.body)).toContain('-100123456789');
    expect(client.calls[1].url).toContain('getMe');
    expect(mockUpsert).toHaveBeenCalledWith(APP_ID, '-100123456789', BOT_TOKEN, 'mailbee_bot');
    expect(mockSetForwardingDestinationForUser).toHaveBeenCalledWith(APP_ID, scope, 'both');
    expect(JSON.stringify(result)).not.toContain(BOT_TOKEN);
  });

  it('lets a mailbox stay on email without a chat or token', async () => {
    const client = new StubHttpClient();
    const result = await makeService(client).save(scope, { applicationId: APP_ID, destinationMode: 'email' });
    expect(result.destinationMode).toBe('email');
    expect(client.calls).toHaveLength(0);
    expect(mockUpsert).not.toHaveBeenCalled();
  });

  it('requires a chat ID for Telegram modes', async () => {
    await expect(
      makeService(new StubHttpClient()).save(scope, { applicationId: APP_ID, destinationMode: 'telegram', botToken: BOT_TOKEN }),
    ).rejects.toBeInstanceOf(BadRequestError);
  });

  it('requires a token the first time Telegram is enabled', async () => {
    await expect(
      makeService(new StubHttpClient()).save(scope, {
        applicationId: APP_ID,
        destinationMode: 'telegram',
        chatId: '-100123456789',
      }),
    ).rejects.toThrow(/bot token is required/);
  });

  it('rejects a rejected verification without exposing the token', async () => {
    const client = new StubHttpClient().queueError(new HttpFetchError(400, 'Bad Request', 'chat not found'));
    const errors: string[] = [];
    const spy = vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
      errors.push(args.map(String).join(' '));
    });
    try {
      await expect(
        makeService(client).save(scope, {
          applicationId: APP_ID,
          destinationMode: 'telegram',
          chatId: '-100123456789',
          botToken: BOT_TOKEN,
        }),
      ).rejects.toThrow(/could not be verified/);
      expect(errors.join('\n')).not.toContain(BOT_TOKEN);
      expect(mockUpsert).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });

  it('refuses to silently move a saved destination to another chat', async () => {
    mockGetByApplicationForUser.mockResolvedValue(destination);
    await expect(
      makeService(new StubHttpClient()).save(scope, { applicationId: APP_ID, destinationMode: 'both', chatId: '-100999999999' }),
    ).rejects.toThrow(/Enter the bot token again/);
  });
});
