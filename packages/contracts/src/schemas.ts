import { z } from 'zod';

/**
 * The request and response shapes the SPA and the worker share.
 *
 * Provider and status literals are written out here rather than imported from
 * `@mail-bee/shared`: this package is zod and `@rexezuge/contracts` only, so the
 * SPA bundle never reaches a backend package. `test/contracts.test.ts` asserts
 * every list below equals the matching constant in `@mail-bee/shared/constants`,
 * so a provider added there and not here fails a test rather than a request.
 */

const PROVIDER_IDS = ['google-gmail', 'microsoft-outlook', 'fastmail-jmap', 'yahoo-mail', 'custom-imap', 'apple-icloud'] as const;
const CONNECTION_METHODS = ['oauth2', 'imap-password'] as const;
const APPLICATION_STATUSES = ['draft', 'connected', 'error'] as const;
const PROCESSED_MESSAGE_STATUSES = ['processing', 'summarized', 'skipped', 'error'] as const;
const DESTINATION_MODES = ['email', 'telegram', 'both'] as const;

/**
Which connection methods each provider accepts.
*/
const PROVIDER_CONNECTION_METHODS: Record<(typeof PROVIDER_IDS)[number], ReadonlyArray<(typeof CONNECTION_METHODS)[number]>> = {
  'google-gmail': ['oauth2', 'imap-password'],
  'microsoft-outlook': ['oauth2', 'imap-password'],
  'fastmail-jmap': ['oauth2', 'imap-password'],
  'yahoo-mail': ['oauth2'],
  'custom-imap': ['oauth2', 'imap-password'],
  'apple-icloud': ['imap-password'],
};

/**
Providers that are reached over IMAP and therefore need a host.
*/
const IMAP_PROVIDER_IDS: ReadonlySet<string> = new Set(['yahoo-mail', 'custom-imap', 'apple-icloud']);

const UUID_PATTERN: RegExp = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const GMAIL_PUBSUB_TOPIC_PATTERN: RegExp = /^projects\/[a-z][a-z0-9-]{4,28}[a-z0-9]\/topics\/[A-Za-z][\w.~+%-]{2,254}$/;

const UuidSchema = z.string().regex(UUID_PATTERN, 'Value must be a valid UUID.');

const nonEmptyStringSchema = (fieldName: string, maxLength: number = 2048) =>
  z
    .string()
    .min(1, `${fieldName} is required.`)
    .max(maxLength, `${fieldName} must be ${maxLength} characters or less.`)
    .refine((value: string): boolean => value.trim().length > 0, `${fieldName} is required.`);

const ProviderIdSchema = z.enum(PROVIDER_IDS);
const ConnectionMethodSchema = z.enum(CONNECTION_METHODS);
const DestinationModeSchema = z.enum(DESTINATION_MODES);
const TelegramChatIdSchema = z
  .string()
  .regex(/^-?\d{5,16}$/, 'chatId must be a numeric Telegram chat ID.')
  .max(17);
const TelegramBotTokenSchema = z.string().regex(/^\d{6,12}:[\w-]{30,64}$/i, 'botToken must be a Telegram bot token from BotFather.');

/**
 * The create-application body. Every rule is a refinement on one object, so the
 * whole combination is checked together and the first failing message is the one
 * the caller sees.
 */
const CreateApplicationBodySchema = z
  .object({
    displayName: nonEmptyStringSchema('displayName', 128),
    providerId: ProviderIdSchema,
    connectionMethod: ConnectionMethodSchema,
    clientId: z.string().max(512).optional(),
    clientSecret: z.string().max(2048).optional(),
    gmailPubsubTopicName: z
      .string()
      .regex(GMAIL_PUBSUB_TOPIC_PATTERN, 'gmailPubsubTopicName must look like projects/{projectId}/topics/{topicName}.')
      .optional(),
    imapHost: z.string().max(253).optional(),
    imapPort: z.number().int().min(1).max(65_535).optional(),
    imapUsername: z.string().max(320).optional(),
    imapPassword: z.string().max(512).optional(),
    smtpHost: z.string().max(253).optional(),
    smtpPort: z.number().int().min(1).max(65_535).optional(),
    enabledFeatures: z.array(z.string()).optional().nullable(),
    timeZone: z.string().max(64).optional().nullable(),
    contentLanguage: z.string().max(32).optional().nullable(),
  })
  .refine(
    (input): boolean => PROVIDER_CONNECTION_METHODS[input.providerId].includes(input.connectionMethod),
    'providerId and connectionMethod are not a supported combination.',
  )
  .refine(
    (input): boolean => input.providerId !== 'google-gmail' || input.connectionMethod !== 'oauth2' || Boolean(input.gmailPubsubTopicName),
    'gmailPubsubTopicName is required for Gmail OAuth2 applications.',
  )
  .refine(
    (input): boolean => !IMAP_PROVIDER_IDS.has(input.providerId) || Boolean(input.imapHost),
    'imapHost is required for IMAP providers.',
  )
  .refine(
    (input): boolean =>
      !(IMAP_PROVIDER_IDS.has(input.providerId) || input.connectionMethod === 'imap-password') || Boolean(input.imapUsername),
    'imapUsername is required for IMAP providers and when using IMAP password authentication.',
  )
  .refine((input): boolean => input.connectionMethod !== 'oauth2' || Boolean(input.clientId), 'clientId is required for OAuth2 providers.')
  .refine(
    (input): boolean => input.connectionMethod !== 'oauth2' || Boolean(input.clientSecret),
    'clientSecret is required for new OAuth2 applications.',
  );

const ApplicationIdBodySchema = z.object({ applicationId: UuidSchema });
const ApplicationIdQuerySchema = z.object({ applicationId: UuidSchema });

const CurrentUserSchema = z.object({
  email: z.string(),
  preferredLanguage: z.string().nullable(),
  limits: z.object({
    maxApplicationsPerUser: z.number(),
    maxContextDocumentsPerApplication: z.number(),
  }),
  aiUsage: z.object({
    estimatedNeurons: z.number(),
    dailyNeuronLimit: z.number(),
    fallbackThreshold: z.number(),
  }),
});

const ApplicationSchema = z.object({
  applicationId: z.string(),
  displayName: z.string(),
  providerId: ProviderIdSchema,
  providerEmail: z.string().nullable().optional(),
  status: z.enum(APPLICATION_STATUSES),
  connectionMethod: ConnectionMethodSchema,
  forwardingDestination: DestinationModeSchema.optional(),
  gmailPubsubTopicName: z.string().nullable().optional(),
  oauth2RedirectUri: z.string().optional(),
  webhookUrl: z.string().optional(),
  watchStatus: z.string().optional(),
  watchExpiresAt: z.number().nullable().optional(),
  lastSummaryAt: z.number().nullable().optional(),
  lastError: z.string().nullable().optional(),
  createdAt: z.number(),
  updatedAt: z.number(),
});

const ProcessedMessageSchema = z.object({
  processedMessageId: z.string(),
  applicationId: z.string(),
  providerId: ProviderIdSchema,
  providerMessageId: z.string(),
  status: z.enum(PROCESSED_MESSAGE_STATUSES),
  errorMessage: z.string().nullable().optional(),
  subject: z.string().max(256).nullable().optional(),
  sender: z.string().max(320).nullable().optional(),
  telegramStatus: z.enum(['sent', 'failed', 'skipped']).nullable().optional(),
  telegramErrorMessage: z.string().nullable().optional(),
  telegramSentAt: z.number().nullable().optional(),
  createdAt: z.number(),
  updatedAt: z.number(),
});

const ListProcessedMessagesQuerySchema = z.object({
  applicationId: UuidSchema.optional(),
  status: z.enum(PROCESSED_MESSAGE_STATUSES).optional(),
  cursor: nonEmptyStringSchema('cursor', 64).optional(),
});

/**
 * The token is write-only: it is never part of a response. It may be omitted
 * when updating an existing destination so a user can switch modes without
 * re-entering it.
 */
const SaveMailboxDestinationBodySchema = z
  .object({
    applicationId: UuidSchema,
    destinationMode: DestinationModeSchema,
    chatId: TelegramChatIdSchema.optional(),
    botToken: TelegramBotTokenSchema.optional(),
  })
  .refine((input): boolean => input.destinationMode === 'email' || Boolean(input.chatId), 'chatId is required for Telegram destinations.');

const TelegramDestinationSchema = z.object({
  applicationId: z.string(),
  chatId: z.string(),
  botUsername: z.string(),
  configured: z.boolean(),
  lastDeliveredAt: z.number().nullable(),
  lastError: z.string().nullable(),
  consecutiveFailures: z.number(),
  createdAt: z.number(),
  updatedAt: z.number(),
});

const MailboxDestinationSchema = z.object({
  applicationId: z.string(),
  destinationMode: DestinationModeSchema,
  telegram: TelegramDestinationSchema.nullable(),
});

const AcceptedSchema = z.object({ message: z.string() });

// ─── Provider callbacks ───

const OAuth2CallbackQuerySchema = z.object({
  code: nonEmptyStringSchema('code', 4096).optional(),
  state: nonEmptyStringSchema('state', 512).optional(),
  error: nonEmptyStringSchema('error', 1024).optional(),
});

const GmailWebhookQuerySchema = z.object({ token: nonEmptyStringSchema('token', 256) });

const GmailWebhookBodySchema = z.object({
  message: z.object({
    data: nonEmptyStringSchema('message.data', 8192),
    messageId: nonEmptyStringSchema('message.messageId', 512).optional(),
    publishTime: nonEmptyStringSchema('message.publishTime', 128).optional(),
  }),
  subscription: nonEmptyStringSchema('subscription', 1024).optional(),
});

const OutlookWebhookQuerySchema = z.object({ validationToken: nonEmptyStringSchema('validationToken', 4096).optional() });

const OutlookNotificationSchema = z.object({
  subscriptionId: nonEmptyStringSchema('subscriptionId', 512),
  clientState: nonEmptyStringSchema('clientState', 256).optional(),
  changeType: nonEmptyStringSchema('changeType', 64).optional(),
  lifecycleEvent: nonEmptyStringSchema('lifecycleEvent', 128).optional(),
  resource: nonEmptyStringSchema('resource', 2048).optional(),
  resourceData: z.object({ id: nonEmptyStringSchema('resourceData.id', 1024).optional() }).optional(),
});

const OutlookWebhookBodySchema = z.object({ value: z.array(OutlookNotificationSchema).optional() });

export {
  AcceptedSchema,
  APPLICATION_STATUSES,
  ApplicationIdBodySchema,
  ApplicationIdQuerySchema,
  ApplicationSchema,
  CONNECTION_METHODS,
  CreateApplicationBodySchema,
  CurrentUserSchema,
  DESTINATION_MODES,
  MailboxDestinationSchema,
  GmailWebhookBodySchema,
  GmailWebhookQuerySchema,
  ListProcessedMessagesQuerySchema,
  OAuth2CallbackQuerySchema,
  OutlookWebhookBodySchema,
  OutlookWebhookQuerySchema,
  PROCESSED_MESSAGE_STATUSES,
  PROVIDER_IDS,
  ProcessedMessageSchema,
  SaveMailboxDestinationBodySchema,
  TelegramChatIdSchema,
  TelegramDestinationSchema,
  TelegramBotTokenSchema,
  UuidSchema,
};
