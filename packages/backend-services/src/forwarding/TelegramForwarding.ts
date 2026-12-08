import { ProcessedMessageDAO, TelegramDestinationDAO, TelegramOutcomeDAO } from '@mail-bee/backend-data/dao';
import type { D1Queryable } from '@mail-bee/backend-data/utils';
import type { DestinationMode } from '@mail-bee/shared/constants';
import { PROVIDER_GOOGLE_GMAIL } from '@mail-bee/shared/constants';
import type { ConnectedApplication } from '@mail-bee/shared/model';
import { logTokenAdjacentError } from '@mail-bee/shared/utils';
import { GmailProviderUtil } from '@mail-bee/provider-clients/gmail';
import { OutlookProviderUtil } from '@mail-bee/provider-clients/outlook';
import { FetchHttpClient } from '@mail-bee/provider-clients';
import { TelegramApiError, buildTelegramText, sendMessage } from '@mail-bee/provider-clients/telegram';
import type { IHttpClient } from '@mail-bee/provider-clients';
import { NonRetryableError, RetryableError } from '@rexezuge/errors';
import { OAuth2AccessTokenService } from '../oauth2/OAuth2AccessTokenService';
import type { OAuth2AccessTokenServiceEnv } from '../oauth2/OAuth2AccessTokenService';
import type { ResolvedForwarding } from './ForwardingService';
import { ForwardingOutcomeRecorder } from './ForwardingOutcomeRecorder';

const FORWARDING_TOKEN_MIN_VALID_SECONDS = 300;
const MESSAGE_GONE_HTTP_STATUSES: ReadonlySet<number> = new Set([404, 410]);

type TelegramDeliveryOutcome = 'sent' | 'duplicate' | 'skipped';

interface TelegramForwardingEnv extends OAuth2AccessTokenServiceEnv {
  DB: D1Queryable;
  AES_ENCRYPTION_KEY_SECRET: SecretsStoreSecret;
}

interface TelegramForwardingDeps {
  client?: IHttpClient;
  destinationDAO?: () => Promise<TelegramDestinationDAO>;
  outcomeDAO?: () => Promise<TelegramOutcomeDAO>;
  processedMessageDAO?: () => Promise<ProcessedMessageDAO>;
}

/**
 * The Telegram side of forwarding, kept out of `ForwardingService` so email's
 * byte-for-byte path stays small. Called from its own durable workflow step: a
 * transient Bot API failure retries this channel without re-sending the email.
 */
class TelegramForwarding {
  private readonly tokens: OAuth2AccessTokenService;
  private readonly deps: {
    client: IHttpClient | undefined;
    destinationDAO: () => Promise<TelegramDestinationDAO>;
    outcomeDAO: () => Promise<TelegramOutcomeDAO>;
    processedMessageDAO: () => Promise<ProcessedMessageDAO>;
  };

  constructor(
    private readonly env: TelegramForwardingEnv,
    deps: TelegramForwardingDeps = {},
  ) {
    this.tokens = new OAuth2AccessTokenService(env);
    const masterKey = (): Promise<string> => env.AES_ENCRYPTION_KEY_SECRET.get();
    const db: D1Queryable = env.DB;
    this.deps = {
      client: deps.client,
      destinationDAO: deps.destinationDAO ?? (async () => new TelegramDestinationDAO(db, await masterKey())),
      outcomeDAO: deps.outcomeDAO ?? (() => Promise.resolve(new TelegramOutcomeDAO(db))),
      processedMessageDAO: deps.processedMessageDAO ?? (async () => new ProcessedMessageDAO(db)),
    };
  }

  public async deliver(resolved: ResolvedForwarding, providerMessageId: string): Promise<TelegramDeliveryOutcome> {
    const { application, destinationMode } = resolved;
    if (destinationMode === 'email') return 'duplicate';

    const outcomeDAO: TelegramOutcomeDAO = await this.deps.outcomeDAO();
    const alreadySent: boolean = (await outcomeDAO.get(application.applicationId, providerMessageId)) === 'sent';
    if (alreadySent) return 'duplicate';

    const destinationDAO: TelegramDestinationDAO = await this.deps.destinationDAO();
    const credentials = await destinationDAO.getCredentials(application.applicationId);
    if (!credentials) {
      await this.record(outcomeDAO, application, providerMessageId, 'failed', 'send:E_NO_DESTINATION', destinationMode);
      throw new NonRetryableError('Telegram forwarding is enabled but no Telegram destination is configured for this mailbox.');
    }

    let raw: string;
    try {
      const accessToken: string = await this.tokens.getAccessToken(application.applicationId, {
        minValidSeconds: FORWARDING_TOKEN_MIN_VALID_SECONDS,
      });
      raw = await this.fetchRaw(application, accessToken, providerMessageId);
    } catch (error: unknown) {
      const reason: string = TelegramForwarding.failureReason(error);
      const gone: boolean = TelegramForwarding.isMessageGone(application, error);
      await this.record(outcomeDAO, application, providerMessageId, gone ? 'skipped' : 'failed', `fetch:${reason}`, destinationMode);
      await this.recordDelivery(destinationDAO, application.applicationId, false, `fetch:${reason}`);
      logTokenAdjacentError('error', `[Telegram] raw message fetch failed (${gone ? 'skipped' : 'retryable'})`, {
        applicationId: application.applicationId,
        providerMessageId,
        stage: 'fetch',
      });
      if (gone) return 'skipped';
      throw new RetryableError('Telegram delivery fetch failed; will retry.');
    }

    // Telegram-only mailboxes never fetch the raw message in the email step,
    // so this is their only chance to label the forwarding log. Best-effort:
    // the recorder swallows write failures, and a DAO construction failure is
    // caught here, so neither can block (or duplicate) the Telegram send.
    try {
      const processedDAO: ProcessedMessageDAO = await this.deps.processedMessageDAO();
      await new ForwardingOutcomeRecorder(processedDAO).headers(application.applicationId, providerMessageId, raw);
    } catch {
      logTokenAdjacentError('error', '[Telegram] failed to record message headers for the log', {
        applicationId: application.applicationId,
        providerMessageId,
        stage: 'record',
      });
    }

    const text: string = buildTelegramText(raw, application.providerEmail ?? application.applicationId);
    try {
      await sendMessage(credentials.botToken, credentials.chatId, text, this.deps.client ?? new FetchHttpClient());
    } catch (error: unknown) {
      const code: string = error instanceof TelegramApiError ? error.code : 'E_TELEGRAM_NETWORK';
      const retryable: boolean = error instanceof TelegramApiError ? error.retryable : true;
      await this.record(outcomeDAO, application, providerMessageId, 'failed', `send:${code}`, destinationMode);
      await this.recordDelivery(destinationDAO, application.applicationId, false, code);
      // Token-adjacent: only the classification is logged, never the caught
      // error, which may carry the bot token or the message body.
      logTokenAdjacentError('error', `[Telegram] send failed (${retryable ? 'retryable' : 'permanent'})`, {
        applicationId: application.applicationId,
        providerMessageId,
        stage: 'send',
        code,
        httpStatus: error instanceof TelegramApiError ? String(error.status ?? '') : '',
      });
      throw retryable
        ? new RetryableError('Telegram delivery failed; will retry.')
        : new NonRetryableError(`Telegram Bot API refused the message (${code}).`);
    }

    // Delivered: bookkeeping failures retry the write only, never the send.
    await this.record(outcomeDAO, application, providerMessageId, 'sent', null, destinationMode);
    await this.recordDelivery(destinationDAO, application.applicationId, true, null);
    return 'sent';
  }

  private async fetchRaw(application: ConnectedApplication, accessToken: string, providerMessageId: string): Promise<string> {
    if (application.providerId === PROVIDER_GOOGLE_GMAIL) {
      return GmailProviderUtil.getRawMessage(accessToken, providerMessageId);
    }
    return OutlookProviderUtil.getRawMessage(accessToken, providerMessageId);
  }

  private static failureReason(error: unknown): string {
    if (error instanceof TelegramApiError) return error.code;
    const status = (error as { status?: unknown })?.status;
    if (typeof status === 'number' && MESSAGE_GONE_HTTP_STATUSES.has(status)) return `E_PROVIDER_MESSAGE_GONE:${status}`;
    return error instanceof Error ? error.name : 'unknown';
  }

  private static isMessageGone(application: ConnectedApplication, error: unknown): boolean {
    const status = (error as { status?: unknown })?.status;
    if (typeof status === 'number' && MESSAGE_GONE_HTTP_STATUSES.has(status)) return true;
    return application.providerId === PROVIDER_GOOGLE_GMAIL
      ? GmailProviderUtil.isMessageNotFoundError(error)
      : OutlookProviderUtil.isMessageNotFoundError(error);
  }

  private async record(
    outcomeDAO: TelegramOutcomeDAO,
    application: ConnectedApplication,
    providerMessageId: string,
    outcome: 'sent' | 'failed' | 'skipped',
    reason: string | null,
    destinationMode: DestinationMode,
  ): Promise<void> {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        await outcomeDAO.mark(application.applicationId, providerMessageId, outcome, reason, destinationMode);
        return;
      } catch {
        // Retry the write only: the message has already been sent (or skipped).
      }
    }
    logTokenAdjacentError('error', '[Telegram] failed to record delivery outcome', {
      applicationId: application.applicationId,
      providerMessageId,
      stage: 'record',
    });
  }

  private async recordDelivery(
    destinationDAO: TelegramDestinationDAO,
    applicationId: string,
    ok: boolean,
    code: string | null,
  ): Promise<void> {
    try {
      await destinationDAO.recordDelivery(applicationId, ok, code);
    } catch {
      logTokenAdjacentError('error', '[Telegram] failed to record destination telemetry', { applicationId });
    }
  }
}

export { TelegramForwarding };
export type { TelegramDeliveryOutcome, TelegramForwardingDeps, TelegramForwardingEnv };
