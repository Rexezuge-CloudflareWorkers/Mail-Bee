import { describe, expect, it, vi } from 'vitest';
import { createClient } from './api';

/**
 * The SPA's client is the contract client over a fake transport: these pin the
 * requests it sends (path, method, JSON body, query) and how an error body reads.
 */
function transport(response: Response) {
  const fetchFn = vi.fn().mockResolvedValue(response);
  return { fetchFn, ...createClient(fetchFn) };
}

const json = (body: unknown, init: ResponseInit = {}): Response =>
  Response.json(body, { status: 200, headers: { 'content-type': 'application/json' }, ...init });

describe('SPA API client', () => {
  it('lists applications from /user/applications', async () => {
    const { api, fetchFn } = transport(json({ applications: [] }));
    await expect(api.listApplications()).resolves.toEqual({ applications: [] });
    expect(fetchFn.mock.calls[0][0]).toBe('/user/applications');
    expect(fetchFn.mock.calls[0][1]).toMatchObject({ method: 'GET', credentials: 'same-origin' });
  });

  it('sends the query as a query string and the body as JSON', async () => {
    const { api, fetchFn } = transport(json({ success: true, deleted: true }));
    await api.deleteApplication({ query: { applicationId: '123e4567-e89b-42d3-a456-426614174000' } });
    expect(fetchFn.mock.calls[0][0]).toBe('/user/application?applicationId=123e4567-e89b-42d3-a456-426614174000');
    expect(fetchFn.mock.calls[0][1]).toMatchObject({ method: 'DELETE' });

    const authorize = transport(json({ authorizationUrl: 'https://example.com', redirectUri: '/cb', expiresAt: 1 }));
    await authorize.api.createOAuth2Authorization({ body: { applicationId: 'app-1' } });
    expect(authorize.fetchFn.mock.calls[0][0]).toBe('/user/application/oauth2/authorize');
    expect(authorize.fetchFn.mock.calls[0][1]).toMatchObject({ method: 'POST', body: '{"applicationId":"app-1"}' });
  });

  it('reads and saves the per-mailbox forwarding destination', async () => {
    const applicationId = '123e4567-e89b-42d3-a456-426614174000';
    const read = transport(json({ destination: { applicationId, destinationMode: 'email', telegram: null } }));
    await expect(read.api.getMailboxDestination({ query: { applicationId } })).resolves.toMatchObject({
      destination: { destinationMode: 'email' },
    });
    expect(read.fetchFn.mock.calls[0][0]).toBe(`/user/application/destination?applicationId=${applicationId}`);
    expect(read.fetchFn.mock.calls[0][1]).toMatchObject({ method: 'GET', credentials: 'same-origin' });

    const save = transport(json({ destination: { applicationId, destinationMode: 'both', telegram: null } }));
    const body = { applicationId, destinationMode: 'both' as const, chatId: '-100123456789' };
    await save.api.saveMailboxDestination({ body });
    expect(save.fetchFn.mock.calls[0][0]).toBe('/user/application/destination');
    expect(save.fetchFn.mock.calls[0][1]).toMatchObject({ method: 'PUT', body: JSON.stringify(body) });
  });

  it('surfaces the server envelope message on failure', async () => {
    const { api } = transport(json({ Exception: { Type: 'BadRequest', Message: 'bad input' } }, { status: 400 }));
    await expect(api.listApplications()).rejects.toThrow('bad input');
  });

  it('reads the current user through the shared transport', async () => {
    const { apiClient, fetchFn } = transport(json({ email: 'a@example.com' }));
    await expect(apiClient.get('/user/me')).resolves.toEqual({ email: 'a@example.com' });
    expect(fetchFn.mock.calls[0][0]).toBe('/user/me');
  });
});
