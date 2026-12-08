import { accessJwksFetch, createMemoryD1, forgeAccessJwt } from '@rexezuge/testing';
import { resetRateLimitForTests } from '@rexezuge/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The deployed worker (`MailBeeWorker`) end to end through `createApiApp`, with real
 * RS256-signed Access tokens and the services behind the routes mocked.
 *
 * What this pins is the HTTP boundary: Access authentication, the CSRF and content
 * guards on `/user/*` (a mutation with no `Origin` is rejected), the body ceiling,
 * contract validation, and that the provider callbacks and webhooks, which are not
 * browser calls, still work with no `Origin` and no Access session.
 */
const {
  upsertUser,
  createUserApplication,
  getCurrentUserSummary,
  getMailboxDestination,
  saveMailboxDestination,
  handleGmail,
  handleOutlook,
  handleLifecycle,
  completeCallback,
} = vi.hoisted(() => ({
  upsertUser: vi.fn(),
  createUserApplication: vi.fn(),
  getCurrentUserSummary: vi.fn(),
  getMailboxDestination: vi.fn(),
  saveMailboxDestination: vi.fn(),
  handleGmail: vi.fn(),
  handleOutlook: vi.fn(),
  handleLifecycle: vi.fn(),
  completeCallback: vi.fn(),
}));

vi.mock('@mail-bee/backend-services/composition', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@mail-bee/backend-services/composition')>();
  const services = new Map<symbol, unknown>([
    [actual.Tokens.UserService, { upsertUser, getCurrentUserSummary }],
    [actual.Tokens.ApplicationService, { createUserApplication, listUserApplications: vi.fn().mockResolvedValue([]) }],
    [actual.Tokens.OAuth2AuthorizationService, { completeCallback }],
    [actual.Tokens.TelegramDestinationService, { get: getMailboxDestination, save: saveMailboxDestination }],
  ]);
  return { ...actual, createRequestScope: () => ({ get: (token: symbol) => services.get(token) }) };
});

vi.mock('@mail-bee/backend-services/webhook', () => ({
  GmailWebhookService: { handleNotification: handleGmail },
  OutlookWebhookService: { handleNotifications: handleOutlook, handleLifecycleNotifications: handleLifecycle },
}));

import { MailBeeWorker } from '@/workers';

const TEAM = 'https://team.example.com';
const AUD = 'aud-123';
const ORIGIN = 'https://app.example.com';
const APP_ID = '123e4567-e89b-42d3-a456-426614174000';

const db = createMemoryD1();
const env = {
  DB: Object.assign(db.asD1<D1Database>(), { withSession: () => Object.assign(db.asD1(), { getBookmark: () => 'bm-1' }) }),
  TEAM_DOMAIN: TEAM,
  POLICY_AUD: AUD,
} as unknown as Env;

const worker = new MailBeeWorker();
const ctx = { waitUntil: () => {}, passThroughOnException: () => {} } as unknown as ExecutionContext;

async function call(path: string, init: RequestInit & { signedIn?: boolean } = {}): Promise<Response> {
  const { signedIn = true, ...rest } = init;
  const headers = new Headers(rest.headers);
  if (signedIn)
    headers.set(
      'cf-access-jwt-assertion',
      await forgeAccessJwt({ email: 'alice@example.com', aud: AUD, teamDomain: TEAM, emailVerified: true }),
    );
  return worker.fetch(new Request(new URL(path, ORIGIN), { ...rest, headers }), env, ctx);
}

const gmailBody = { displayName: 'Inbox', providerId: 'google-gmail', connectionMethod: 'oauth2' };
const createBody = {
  displayName: 'Inbox',
  providerId: 'microsoft-outlook',
  connectionMethod: 'oauth2',
  clientId: 'client',
  clientSecret: 'secret',
};
const json = (body: unknown): RequestInit => ({
  method: 'POST',
  body: JSON.stringify(body),
  headers: { 'content-type': 'application/json', origin: ORIGIN },
});

describe('MailBeeWorker over createApiApp', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', accessJwksFetch(TEAM));
    resetRateLimitForTests();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'info').mockImplementation(() => {});
    upsertUser.mockResolvedValue({ id: 'user-1', email: 'alice@example.com', anchorEmail: 'alice@example.com' });
    getCurrentUserSummary.mockResolvedValue({
      preferredLanguage: null,
      limits: { maxApplicationsPerUser: 20, maxContextDocumentsPerApplication: 5 },
      aiUsage: { estimatedNeurons: 0, dailyNeuronLimit: 10, fallbackThreshold: 8 },
    });
    createUserApplication.mockResolvedValue({ applicationId: APP_ID });
    getMailboxDestination.mockResolvedValue({ applicationId: APP_ID, destinationMode: 'email', telegram: null });
    saveMailboxDestination.mockResolvedValue({ applicationId: APP_ID, destinationMode: 'both', telegram: null });
    handleGmail.mockResolvedValue(undefined);
    handleOutlook.mockResolvedValue(undefined);
    handleLifecycle.mockResolvedValue(undefined);
    completeCallback.mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  describe('Access authentication', () => {
    it('serves the account to a signed-in caller, no-store, with the D1 bookmark round-tripped', async () => {
      const response = await call('/user/me');
      expect(response.status).toBe(200);
      await expect(response.json()).resolves.toMatchObject({ email: 'alice@example.com', limits: { maxApplicationsPerUser: 20 } });
      expect(response.headers.get('cache-control')).toContain('no-store');
      expect(response.headers.get('x-d1-bookmark')).toBe('bm-1');
      expect(response.headers.get('x-request-id')).toBeTruthy();
    });

    it('rejects a request with no Access token', async () => {
      const response = await call('/user/me', { signedIn: false });
      expect(response.status).toBe(401);
      await expect(response.json()).resolves.toHaveProperty('Exception.Type');
      expect(upsertUser).not.toHaveBeenCalled();
    });

    it('rejects a token whose email is unverified', async () => {
      const token = await forgeAccessJwt({ email: 'alice@example.com', aud: AUD, teamDomain: TEAM, emailVerified: false });
      const response = await worker.fetch(new Request(`${ORIGIN}/user/me`, { headers: { 'cf-access-jwt-assertion': token } }), env, ctx);
      expect(response.status).toBe(401);
    });

    it('fails closed when the account cannot be resolved', async () => {
      upsertUser.mockResolvedValue({ id: '', email: 'alice@example.com', anchorEmail: 'alice@example.com' });
      expect((await call('/user/me')).status).toBe(401);
    });
  });

  describe('request guards on /user/*', () => {
    it('rejects a mutation that carries neither Origin nor Referer', async () => {
      const response = await call('/user/application', {
        method: 'POST',
        body: JSON.stringify(createBody),
        headers: { 'content-type': 'application/json' },
      });
      expect(response.status).toBe(403);
      expect(createUserApplication).not.toHaveBeenCalled();
    });

    it('rejects a mutation from another origin', async () => {
      const init = json(createBody);
      const response = await call('/user/application', {
        ...init,
        headers: { ...(init.headers as Record<string, string>), origin: 'https://evil.example' },
      });
      expect(response.status).toBe(403);
      expect(createUserApplication).not.toHaveBeenCalled();
    });

    it('rejects a DELETE without an Origin too', async () => {
      const response = await call(`/user/application?applicationId=${APP_ID}`, { method: 'DELETE' });
      expect(response.status).toBe(403);
    });

    it('rejects a mutation that is not JSON', async () => {
      const response = await call('/user/application', {
        method: 'POST',
        body: 'x=1',
        headers: { 'content-type': 'text/plain', origin: ORIGIN },
      });
      expect(response.status).toBe(415);
    });

    it('rejects a body over the 1 MiB ceiling', async () => {
      const response = await call('/user/application', {
        method: 'POST',
        body: JSON.stringify({ ...createBody, displayName: 'x'.repeat(1_100_000) }),
        headers: { 'content-type': 'application/json', origin: ORIGIN },
      });
      expect(response.status).toBe(413);
    });

    it('answers a method outside the allow-list with 405, and a cross-origin preflight is no longer approved', async () => {
      expect((await call('/user/me', { method: 'PROPFIND' })).status).toBe(405);
      const preflight = await call('/user/me', { method: 'OPTIONS', headers: { origin: 'https://evil.example' } });
      expect(preflight.headers.get('access-control-allow-origin')).toBeNull();
    });

    it('accepts a same-origin JSON mutation and validates it against the contract', async () => {
      const ok = await call('/user/application', json(createBody));
      expect(ok.status).toBe(200);
      await expect(ok.json()).resolves.toEqual({ application: { applicationId: APP_ID } });
      expect(createUserApplication).toHaveBeenCalledWith(
        { id: 'user-1', email: 'alice@example.com', anchorEmail: 'alice@example.com' },
        expect.objectContaining({ providerId: 'microsoft-outlook', clientId: 'client' }),
        expect.any(Request),
      );

      const bad = await call('/user/application', json({ ...createBody, clientSecret: undefined }));
      expect(bad.status).toBe(400);
      const unsupported = await call('/user/application', json({ ...gmailBody, providerId: 'apple-icloud', connectionMethod: 'oauth2' }));
      expect(unsupported.status).toBe(400);
    });

    it('reads and saves a per-mailbox destination behind Access and the mutation guards', async () => {
      const read = await call(`/user/application/destination?applicationId=${APP_ID}`);
      expect(read.status).toBe(200);
      await expect(read.json()).resolves.toMatchObject({ destination: { destinationMode: 'email' } });
      expect(getMailboxDestination).toHaveBeenCalledWith(
        { id: 'user-1', email: 'alice@example.com', anchorEmail: 'alice@example.com' },
        APP_ID,
      );

      const body = {
        applicationId: APP_ID,
        destinationMode: 'telegram',
        chatId: '-100123456789',
        botToken: `123456789:${'a'.repeat(35)}`,
      };
      const saved = await call('/user/application/destination', {
        method: 'PUT',
        body: JSON.stringify(body),
        headers: { 'content-type': 'application/json', origin: ORIGIN },
      });
      expect(saved.status).toBe(200);
      await expect(saved.json()).resolves.toMatchObject({ destination: { destinationMode: 'both' } });
      expect(saveMailboxDestination).toHaveBeenCalledWith(expect.objectContaining({ id: 'user-1' }), body);

      const invalid = await call('/user/application/destination', {
        method: 'PUT',
        body: JSON.stringify({ ...body, chatId: 'not-a-chat-id' }),
        headers: { 'content-type': 'application/json', origin: ORIGIN },
      });
      expect(invalid.status).toBe(400);
      expect(saveMailboxDestination).toHaveBeenCalledTimes(1);

      const crossOrigin = await call('/user/application/destination', {
        method: 'PUT',
        body: JSON.stringify(body),
        headers: { 'content-type': 'application/json', origin: 'https://evil.example' },
      });
      expect(crossOrigin.status).toBe(403);
    });

    it('accepts a Referer from the same origin in place of Origin', async () => {
      const response = await call('/user/application', {
        method: 'POST',
        body: JSON.stringify(createBody),
        headers: { 'content-type': 'application/json', referer: `${ORIGIN}/user/` },
      });
      expect(response.status).toBe(200);
    });
  });

  describe('provider calls (not browser-originated)', () => {
    it('accepts a Gmail push with no Origin and no Access session', async () => {
      const response = await call(`/api/webhooks/gmail/${APP_ID}?token=secret`, {
        signedIn: false,
        method: 'POST',
        body: JSON.stringify({ message: { data: 'eyJ9', messageId: 'm-1' } }),
        headers: { 'content-type': 'application/json' },
      });
      expect(response.status).toBe(200);
      expect(handleGmail).toHaveBeenCalledWith(
        expect.objectContaining({ applicationId: APP_ID, token: 'secret', pubsubMessageId: 'm-1' }),
        expect.anything(),
      );
    });

    it('rejects a Gmail push without its token', async () => {
      const response = await call(`/api/webhooks/gmail/${APP_ID}`, {
        signedIn: false,
        method: 'POST',
        body: JSON.stringify({ message: { data: 'eyJ9' } }),
        headers: { 'content-type': 'application/json' },
      });
      expect(response.status).toBe(400);
      expect(handleGmail).not.toHaveBeenCalled();
    });

    it('still refuses a non-JSON webhook body', async () => {
      const response = await call(`/api/webhooks/gmail/${APP_ID}?token=secret`, {
        signedIn: false,
        method: 'POST',
        body: 'data=1',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
      });
      expect(response.status).toBe(415);
    });

    it('answers the Outlook handshake with the token as text/plain', async () => {
      for (const path of [`/api/webhooks/outlook/${APP_ID}`, `/api/webhooks/outlook/lifecycle/${APP_ID}`]) {
        const get = await call(`${path}?validationToken=abc%20123`, { signedIn: false });
        expect(get.status).toBe(200);
        expect(get.headers.get('content-type')).toContain('text/plain');
        await expect(get.text()).resolves.toBe('abc 123');
        const post = await call(`${path}?validationToken=abc`, {
          signedIn: false,
          method: 'POST',
          headers: { 'content-length': '0', 'content-type': 'text/plain' },
        });
        expect(post.status).toBe(200);
        await expect(post.text()).resolves.toBe('abc');
      }
      expect(handleOutlook).not.toHaveBeenCalled();
      expect(handleLifecycle).not.toHaveBeenCalled();
    });

    it('queues Outlook notifications and lifecycle events with a 202', async () => {
      const body = JSON.stringify({ value: [{ subscriptionId: 's-1', clientState: 'cs' }] });
      const headers = { 'content-type': 'application/json' };
      const notify = await call(`/api/webhooks/outlook/${APP_ID}`, { signedIn: false, method: 'POST', body, headers });
      expect(notify.status).toBe(202);
      expect(handleOutlook).toHaveBeenCalledWith(
        APP_ID,
        [{ subscriptionId: 's-1', clientState: 'cs' }],
        expect.anything(),
        expect.any(String),
      );
      const lifecycle = await call(`/api/webhooks/outlook/lifecycle/${APP_ID}`, { signedIn: false, method: 'POST', body, headers });
      expect(lifecycle.status).toBe(202);
      expect(handleLifecycle).toHaveBeenCalledWith(APP_ID, expect.any(Array), expect.anything());
    });

    it('redirects the OAuth2 callback into the SPA, on success and on failure', async () => {
      const ok = await call(`/api/oauth2/callback/${APP_ID}?code=c&state=s`, { signedIn: false });
      expect(ok.status).toBe(302);
      expect(ok.headers.get('location')).toBe(`/user/?oauth2=connected&applicationId=${APP_ID}`);

      completeCallback.mockRejectedValueOnce(new Error('state mismatch'));
      const failed = await call(`/api/oauth2/callback/${APP_ID}?code=c&state=s`, { signedIn: false });
      expect(failed.headers.get('location')).toBe('/user/?oauth2=error&message=state%20mismatch');

      const denied = await call(`/api/oauth2/callback/${APP_ID}?error=access_denied`, { signedIn: false });
      expect(denied.headers.get('location')).toBe('/user/?oauth2=error&message=access_denied');

      expect((await call(`/api/oauth2/callback/${APP_ID}`, { signedIn: false })).status).toBe(400);
    });
  });

  describe('the shell', () => {
    it('redirects / and /user into the SPA and serves it only behind Access', async () => {
      const root = await call('/', { signedIn: false });
      expect(root.status).toBe(302);
      expect(root.headers.get('location')).toBe('/user/');
      expect((await call('/user/anything', { signedIn: false })).status).toBe(401);
      expect((await call('/user/anything')).status).toBe(200);
      expect((await call('/elsewhere', { signedIn: false })).status).toBe(404);
    });
  });
});
