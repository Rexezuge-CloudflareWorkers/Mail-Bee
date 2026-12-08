import { defineContract, defineEndpoint } from '@rexezuge/contracts';
import { z } from 'zod';
import {
  AcceptedSchema,
  ApplicationIdBodySchema,
  ApplicationIdQuerySchema,
  ApplicationSchema,
  CreateApplicationBodySchema,
  CurrentUserSchema,
  GmailWebhookBodySchema,
  GmailWebhookQuerySchema,
  ListProcessedMessagesQuerySchema,
  MailboxDestinationSchema,
  OAuth2CallbackQuerySchema,
  OutlookWebhookBodySchema,
  OutlookWebhookQuerySchema,
  ProcessedMessageSchema,
  SaveMailboxDestinationBodySchema,
} from './schemas';

/**
 * The account and mailbox endpoints, served behind Cloudflare Access and called
 * by the SPA through `createContractClient`.
 */
const userContract = defineContract({
  getCurrentUser: defineEndpoint({
    method: 'GET',
    path: '/user/me',
    summary: 'Get current user',
    tags: ['User'],
    auth: 'access',
    response: CurrentUserSchema,
  }),
  listApplications: defineEndpoint({
    method: 'GET',
    path: '/user/applications',
    summary: 'List connected mailbox applications',
    tags: ['Applications'],
    auth: 'access',
    response: z.object({ applications: z.array(ApplicationSchema) }),
  }),
  createApplication: defineEndpoint({
    method: 'POST',
    path: '/user/application',
    summary: 'Create connected mailbox application',
    tags: ['Applications'],
    auth: 'access',
    body: CreateApplicationBodySchema,
    response: z.object({ application: ApplicationSchema }),
  }),
  deleteApplication: defineEndpoint({
    method: 'DELETE',
    path: '/user/application',
    summary: 'Delete connected application',
    tags: ['Applications'],
    auth: 'access',
    query: ApplicationIdQuerySchema,
    response: z.object({ success: z.boolean(), deleted: z.boolean() }),
    errors: { 404: 'No such application' },
  }),
  createOAuth2Authorization: defineEndpoint({
    method: 'POST',
    path: '/user/application/oauth2/authorize',
    summary: 'Create OAuth2 authorization URL',
    tags: ['Applications'],
    auth: 'access',
    body: ApplicationIdBodySchema,
    response: z.object({ authorizationUrl: z.string(), redirectUri: z.string(), expiresAt: z.number() }),
    errors: { 404: 'No such application' },
  }),
  startApplicationWatch: defineEndpoint({
    method: 'POST',
    path: '/user/application/watch',
    summary: 'Start provider push notifications',
    tags: ['Applications'],
    auth: 'access',
    body: ApplicationIdBodySchema,
    response: z.object({
      message: z.string(),
      webhookUrl: z.string(),
      watchStatus: z.string(),
      watchExpiresAt: z.number().optional(),
      status: z.literal('active'),
    }),
    errors: { 404: 'No such application' },
  }),
  stopApplicationWatch: defineEndpoint({
    method: 'POST',
    path: '/user/application/stop',
    summary: 'Stop provider push notifications',
    tags: ['Applications'],
    auth: 'access',
    body: ApplicationIdBodySchema,
    response: z.object({ message: z.string(), stopped: z.boolean() }),
    errors: { 404: 'No such application' },
  }),
  listProcessedMessages: defineEndpoint({
    method: 'GET',
    path: '/user/application/messages',
    summary: 'List processed messages for the authenticated user',
    tags: ['Processing'],
    auth: 'access',
    query: ListProcessedMessagesQuerySchema,
    response: z.object({ messages: z.array(ProcessedMessageSchema), nextCursor: z.string().optional() }),
  }),
  getMailboxDestination: defineEndpoint({
    method: 'GET',
    path: '/user/application/destination',
    summary: 'Get the forwarding destination for a mailbox',
    tags: ['Applications'],
    auth: 'access',
    query: ApplicationIdQuerySchema,
    response: z.object({ destination: MailboxDestinationSchema }),
    errors: { 404: 'No such application' },
  }),
  saveMailboxDestination: defineEndpoint({
    method: 'PUT',
    path: '/user/application/destination',
    summary: 'Set the forwarding destination for a mailbox',
    tags: ['Applications'],
    auth: 'access',
    body: SaveMailboxDestinationBodySchema,
    response: z.object({ destination: MailboxDestinationSchema }),
    errors: { 404: 'No such application' },
  }),
});

/**
 * What providers call: the OAuth2 redirect and the two webhook families.
 *
 * `auth: 'public'` means no Access session: the callback is protected by its
 * one-time `state` and PKCE verifier, the webhooks by a per-subscription secret
 * or `clientState` that the handler checks before anything is enqueued. These are
 * not browser calls, so the SPA never imports this contract.
 */
const providerContract = defineContract({
  oauth2Callback: defineEndpoint({
    method: 'GET',
    path: '/api/oauth2/callback/:applicationId',
    summary: 'OAuth2 provider callback',
    description: 'Redirects to the user UI after the callback is processed.',
    tags: ['OAuth2'],
    auth: 'public',
    params: z.object({ applicationId: z.string() }),
    query: OAuth2CallbackQuerySchema,
    response: z.object({}),
  }),
  gmailWebhook: defineEndpoint({
    method: 'POST',
    path: '/api/webhooks/gmail/:applicationId',
    summary: 'Receive Gmail Pub/Sub push notification',
    tags: ['Webhooks'],
    auth: 'public',
    params: z.object({ applicationId: z.string() }),
    query: GmailWebhookQuerySchema,
    body: GmailWebhookBodySchema,
    response: AcceptedSchema,
  }),
  outlookWebhookValidation: defineEndpoint({
    method: 'GET',
    path: '/api/webhooks/outlook/:applicationId',
    summary: 'Answer the Microsoft Graph validation handshake',
    tags: ['Webhooks'],
    auth: 'public',
    params: z.object({ applicationId: z.string() }),
    query: OutlookWebhookQuerySchema,
    response: AcceptedSchema,
  }),
  outlookWebhook: defineEndpoint({
    method: 'POST',
    path: '/api/webhooks/outlook/:applicationId',
    summary: 'Receive Microsoft Graph Outlook notification',
    tags: ['Webhooks'],
    auth: 'public',
    params: z.object({ applicationId: z.string() }),
    query: OutlookWebhookQuerySchema,
    body: OutlookWebhookBodySchema,
    response: AcceptedSchema,
  }),
  outlookLifecycleValidation: defineEndpoint({
    method: 'GET',
    path: '/api/webhooks/outlook/lifecycle/:applicationId',
    summary: 'Answer the Microsoft Graph lifecycle validation handshake',
    tags: ['Webhooks'],
    auth: 'public',
    params: z.object({ applicationId: z.string() }),
    query: OutlookWebhookQuerySchema,
    response: AcceptedSchema,
  }),
  outlookLifecycleWebhook: defineEndpoint({
    method: 'POST',
    path: '/api/webhooks/outlook/lifecycle/:applicationId',
    summary: 'Receive Microsoft Graph lifecycle notification',
    tags: ['Webhooks'],
    auth: 'public',
    params: z.object({ applicationId: z.string() }),
    query: OutlookWebhookQuerySchema,
    body: OutlookWebhookBodySchema,
    response: AcceptedSchema,
  }),
});

export { providerContract, userContract };
export {
  APPLICATION_STATUSES,
  CONNECTION_METHODS,
  DESTINATION_MODES,
  PROCESSED_MESSAGE_STATUSES,
  PROVIDER_IDS,
  TelegramBotTokenSchema,
  TelegramChatIdSchema,
} from './schemas';
export type MailboxDestinationDto = z.infer<typeof MailboxDestinationSchema>;
export type ApplicationDto = z.infer<typeof ApplicationSchema>;
export type CurrentUserDto = z.infer<typeof CurrentUserSchema>;
export type ProcessedMessageDto = z.infer<typeof ProcessedMessageSchema>;
export type CreateApplicationInput = z.input<typeof CreateApplicationBodySchema>;
