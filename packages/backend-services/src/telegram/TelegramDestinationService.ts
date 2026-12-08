import { ConnectedApplicationDAO, TelegramDestinationDAO } from '@mail-bee/backend-data/dao';
import type { UserScope } from '@mail-bee/backend-data/dao';
import type { D1Queryable } from '@mail-bee/backend-data/utils';
import type { DestinationMode } from '@mail-bee/shared/constants';
import type { MailboxDestination } from '@mail-bee/shared/model';
import { logTokenAdjacentError } from '@mail-bee/shared/utils';
import { FetchHttpClient } from '@mail-bee/provider-clients';
import { getChat, getMe, TelegramApiError } from '@mail-bee/provider-clients/telegram';
import type { IHttpClient } from '@mail-bee/provider-clients';
import { BadRequestError, NotFoundError } from '@rexezuge/errors';

interface TelegramDestinationServiceEnv {
  DB: D1Queryable;
  AES_ENCRYPTION_KEY_SECRET: SecretsStoreSecret;
}

interface SaveMailboxDestinationInput {
  applicationId: string;
  destinationMode: DestinationMode;
  chatId?: string;
  botToken?: string;
}

interface TelegramDestinationServiceDeps {
  client?: IHttpClient;
  applicationDAO?: () => Promise<ConnectedApplicationDAO>;
  destinationDAO?: () => Promise<TelegramDestinationDAO>;
}

/**
 * The per-mailbox destination setting behind `/user/application/destination`.
 * A user-supplied bot token is verified with the Bot API, sealed by the DAO and
 * never returned to the SPA.
 */
class TelegramDestinationService {
  private readonly deps: {
    client: IHttpClient | undefined;
    applicationDAO: () => Promise<ConnectedApplicationDAO>;
    destinationDAO: () => Promise<TelegramDestinationDAO>;
  };

  constructor(
    private readonly env: TelegramDestinationServiceEnv,
    deps: TelegramDestinationServiceDeps = {},
  ) {
    const masterKey = (): Promise<string> => env.AES_ENCRYPTION_KEY_SECRET.get();
    const db: D1Queryable = env.DB;
    this.deps = {
      client: deps.client,
      applicationDAO: deps.applicationDAO ?? (async () => new ConnectedApplicationDAO(db, await masterKey())),
      destinationDAO: deps.destinationDAO ?? (async () => new TelegramDestinationDAO(db, await masterKey())),
    };
  }

  public async get(scope: UserScope, applicationId: string): Promise<MailboxDestination> {
    const application = await this.ownedApplication(scope, applicationId);
    const telegram = await (await this.deps.destinationDAO()).getByApplicationForUser(applicationId, scope);
    return {
      applicationId,
      destinationMode: application.forwardingDestination ?? 'email',
      telegram,
    };
  }

  public async save(scope: UserScope, input: SaveMailboxDestinationInput): Promise<MailboxDestination> {
    await this.ownedApplication(scope, input.applicationId);
    const dao = await this.deps.destinationDAO();
    const existing = await dao.getByApplicationForUser(input.applicationId, scope);

    if (input.destinationMode !== 'email') {
      const chatId: string | undefined = input.chatId?.trim();
      if (!chatId) throw new BadRequestError('A Telegram chat ID is required when Telegram forwarding is enabled.');

      if (input.botToken) {
        await this.verify(input.botToken, chatId, input.applicationId);
        const username: string = await this.botUsername(input.botToken);
        await dao.upsert(input.applicationId, chatId, input.botToken, username);
      } else if (!existing) {
        throw new BadRequestError('A Telegram bot token is required the first time you enable Telegram forwarding.');
      } else if (existing.chatId !== chatId) {
        throw new BadRequestError('Enter the bot token again when changing the Telegram chat.');
      }
    }

    const updated: boolean = await dao.setForwardingDestinationForUser(input.applicationId, scope, input.destinationMode);
    if (!updated) throw new NotFoundError('Mailbox not found.');
    return this.get(scope, input.applicationId);
  }

  private async ownedApplication(scope: UserScope, applicationId: string) {
    const application = await (await this.deps.applicationDAO()).getByIdForUser(applicationId, scope);
    if (!application) throw new NotFoundError('Mailbox not found.');
    return application;
  }

  /**
   * `getMe` proves the token is live; `getChat` proves the bot can see the chat
   * (which requires the user to have started it first). Both calls are
   * token-adjacent: only their classification is logged.
   */
  private async verify(botToken: string, chatId: string, applicationId: string): Promise<void> {
    const client: IHttpClient = this.deps.client ?? new FetchHttpClient();
    try {
      await getChat(botToken, chatId, client);
    } catch (error: unknown) {
      const code: string = error instanceof TelegramApiError ? error.code : '';
      const status: string = error instanceof TelegramApiError ? String(error.status ?? '') : '';
      logTokenAdjacentError('error', '[Telegram] destination verification failed', { applicationId, code, httpStatus: status });
      throw new BadRequestError('Telegram token or chat could not be verified. Check the token and add the bot to the chat first.');
    }
  }

  private async botUsername(botToken: string): Promise<string> {
    try {
      const profile = await getMe(botToken, this.deps.client ?? new FetchHttpClient());
      return profile.username ?? '';
    } catch {
      // Verification above already proved the token works; a missing username
      // only affects the display label.
      return '';
    }
  }
}

export { TelegramDestinationService };
export type { SaveMailboxDestinationInput, TelegramDestinationServiceDeps, TelegramDestinationServiceEnv };
