import { registerContract } from '@rexezuge/http/hono';
import { userContract } from '@mail-bee/contracts';
import { Tokens, createRequestScope } from '@mail-bee/backend-services/composition';
import { BaseUrlUtil } from '@mail-bee/shared/utils';
import { accountOf } from '../types/ApiContext';
import type { ApiApp } from '../types/ApiContext';

/**
 * The `/user/*` endpoints, behind Cloudflare Access.
 *
 * The request is already validated by the contract (params, query and body), so
 * a handler reads `input` and never re-parses the URL.
 */
function registerUserRoutes(app: ApiApp): void {
  registerContract(app, userContract, {
    getCurrentUser: async (_input, c) => {
      const scope = createRequestScope(c.env);
      // The current sign-in address, shown back to the user.
      const email = c.get('AuthenticatedUserEmailAddress');
      const summary = await scope.get(Tokens.UserService).getCurrentUserSummary(email);
      return { email, ...summary };
    },

    listApplications: async (_input, c) => ({
      applications: await createRequestScope(c.env).get(Tokens.ApplicationService).listUserApplications(accountOf(c), c.req.raw),
    }),

    createApplication: async ({ body }, c) => ({
      application: await createRequestScope(c.env).get(Tokens.ApplicationService).createUserApplication(accountOf(c), body, c.req.raw),
    }),

    deleteApplication: async ({ query }, c) => {
      await createRequestScope(c.env).get(Tokens.ApplicationService).deleteUserApplication(accountOf(c), query.applicationId);
      return { success: true, deleted: true };
    },

    createOAuth2Authorization: ({ body }, c) =>
      createRequestScope(c.env).get(Tokens.OAuth2AuthorizationService).createAuthorization(accountOf(c), body.applicationId, c.req.raw),

    startApplicationWatch: async ({ body }, c) => {
      const result = await createRequestScope(c.env)
        .get(Tokens.WatchService)
        .startApplicationWatch(accountOf(c), body.applicationId, BaseUrlUtil.getBaseUrl(c.req.raw));
      return { ...result, status: 'active' as const };
    },

    stopApplicationWatch: async ({ body }, c) => {
      await createRequestScope(c.env).get(Tokens.WatchService).stopApplicationWatch(accountOf(c), body.applicationId);
      return { message: 'Provider notifications stopped.', stopped: true };
    },

    listProcessedMessages: ({ query }, c) =>
      createRequestScope(c.env).get(Tokens.ProcessingService).listProcessedMessages(accountOf(c), {
        applicationId: query.applicationId,
        status: query.status,
        cursor: query.cursor,
      }),

    getMailboxDestination: async ({ query }, c) => ({
      destination: await createRequestScope(c.env).get(Tokens.TelegramDestinationService).get(accountOf(c), query.applicationId),
    }),

    saveMailboxDestination: async ({ body }, c) => ({
      destination: await createRequestScope(c.env).get(Tokens.TelegramDestinationService).save(accountOf(c), body),
    }),
  });
}

export { registerUserRoutes };
