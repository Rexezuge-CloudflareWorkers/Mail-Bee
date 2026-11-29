import { isD1DailyLimitError, openSession, readBookmark, withBookmark } from '@rexezuge/d1';
import { createApiApp } from '@rexezuge/http/hono';
import { AbstractEntrypointWorker, createLogger } from '@rexezuge/runtime';
import { logError } from '@mail-bee/shared/utils';
import { userAuthentication } from '../middleware';
import { registerProviderRoutes } from '../routes/providerRoutes';
import { registerSpaShell } from '../routes/spaShell';
import { registerUserRoutes } from '../routes/userRoutes';
import type { ApiApp, ApiVariables } from '../types/ApiContext';

/**
The deployed Worker: HTTP API + SPA shell; the cron entry forwards to the cron Durable Object.
*/
class MailBeeWorker extends AbstractEntrypointWorker {
  protected readonly app: ApiApp;

  constructor() {
    super();
    this.app = createApiApp<Env, ApiVariables>({
      logger: (env) => createLogger('api', 'Rexezuge-CloudflareWorkers/Mail-Bee', env),
      // `/user/*` is account data and `/api/*` carries provider credentials: both are `no-store` (the default).
      d1: { binding: 'DB', bookmarks: { openSession, readBookmark, withBookmark }, paths: ['/user/*', '/api/*'] },
      errors: {
        dailyLimit: isD1DailyLimitError,
        // The raw error of a 5xx goes through the sanitizing logger, never as a bare value.
        reportUnhandled: (error, context) => logError('error', `Responding with a ${String(context.status)} (${context.route})`, error),
      },
      // Guards: the kit's defaults, with no excludes. A `/user/*` mutation needs a same-origin `Origin` (or
      // `Referer`) and a JSON body; `/api/*` webhooks and the OAuth2 callback are provider calls that carry no
      // cookie, so the origin guard (scoped to `/user/*`) never sees them, and they are JSON or body-less.
      auth: { '/user/*': userAuthentication() },
      rateLimits: [
        // Before auth, per address: the callback is public and `state` / PKCE brute-force is the threat.
        { path: '/api/oauth2/callback/*', keyPrefix: 'public-callback', windowMs: 60_000, max: 30, key: 'ip' },
        // After auth, per account: a runaway client, not an attacker. Webhooks are deliberately not limited:
        // providers batch and retry, they are authenticated by a secret checked before work is enqueued, and a
        // ceiling low enough to matter would drop real mail.
        { path: '/user/*', keyPrefix: 'user-api', windowMs: 60_000, max: 300 },
      ],
      routes: (app, { hono }) => {
        registerUserRoutes(app);
        registerProviderRoutes(app);
        registerSpaShell(hono);
      },
    });
  }

  protected onRequest(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    return Promise.resolve(this.app.fetch(request, env, ctx));
  }

  /**
   * The kit's default `onScheduled` forwards each tick to `CRON_TASKS`'s `global` instance.
   */
  protected override cronTasksNamespace(env: Env): DurableObjectNamespace {
    return env.CRON_TASKS;
  }
}

export { MailBeeWorker };
