import { describe, expect, it } from 'vitest';
import { CONNECTION_METHODS, PROCESSED_MESSAGE_STATUSES, PROVIDER_IDS, providerContract, userContract } from '@mail-bee/contracts';
import { APPLICATION_STATUSES } from '@mail-bee/contracts';
import {
  CONNECTED_APPLICATION_STATUS_CONNECTED,
  CONNECTED_APPLICATION_STATUS_DRAFT,
  CONNECTED_APPLICATION_STATUS_ERROR,
  CONNECTION_METHOD_IMAP_PASSWORD,
  CONNECTION_METHOD_OAUTH2,
  PROCESSED_MESSAGE_STATUS_ERROR,
  PROCESSED_MESSAGE_STATUS_PROCESSING,
  PROCESSED_MESSAGE_STATUS_SKIPPED,
  PROCESSED_MESSAGE_STATUS_SUMMARIZED,
  PROVIDER_APPLE_ICLOUD,
  PROVIDER_CUSTOM_IMAP,
  PROVIDER_FASTMAIL_JMAP,
  PROVIDER_GOOGLE_GMAIL,
  PROVIDER_MICROSOFT_OUTLOOK,
  PROVIDER_SUPPORTED_CONNECTION_METHODS,
  PROVIDER_YAHOO_MAIL,
  IMAP_PROVIDERS,
} from '@mail-bee/shared/constants';
import { CreateApplicationBodySchema } from '../packages/contracts/src/schemas';

/**
 * `@mail-bee/contracts` is zod and the contract kit only, so the SPA bundle never
 * reaches a backend package; its provider and status lists are therefore written
 * out. This is the guard that keeps them equal to the backend constants.
 */
describe('contracts stay in step with the shared constants', () => {
  it('lists the same providers, connection methods and statuses', () => {
    expect([...PROVIDER_IDS].sort()).toEqual(
      [
        PROVIDER_GOOGLE_GMAIL,
        PROVIDER_MICROSOFT_OUTLOOK,
        PROVIDER_FASTMAIL_JMAP,
        PROVIDER_YAHOO_MAIL,
        PROVIDER_CUSTOM_IMAP,
        PROVIDER_APPLE_ICLOUD,
      ].sort(),
    );
    expect([...CONNECTION_METHODS].sort()).toEqual([CONNECTION_METHOD_OAUTH2, CONNECTION_METHOD_IMAP_PASSWORD].sort());
    expect([...APPLICATION_STATUSES].sort()).toEqual(
      [CONNECTED_APPLICATION_STATUS_CONNECTED, CONNECTED_APPLICATION_STATUS_DRAFT, CONNECTED_APPLICATION_STATUS_ERROR].sort(),
    );
    expect([...PROCESSED_MESSAGE_STATUSES].sort()).toEqual(
      [
        PROCESSED_MESSAGE_STATUS_ERROR,
        PROCESSED_MESSAGE_STATUS_PROCESSING,
        PROCESSED_MESSAGE_STATUS_SKIPPED,
        PROCESSED_MESSAGE_STATUS_SUMMARIZED,
      ].sort(),
    );
  });

  it('accepts exactly the provider and connection-method pairs the backend supports', () => {
    const base = {
      displayName: 'x',
      clientId: 'c',
      clientSecret: 's',
      imapHost: 'imap.example.com',
      imapUsername: 'u',
      gmailPubsubTopicName: 'projects/my-project/topics/mail-bee',
    };
    for (const providerId of PROVIDER_IDS) {
      for (const connectionMethod of CONNECTION_METHODS) {
        const supported = (PROVIDER_SUPPORTED_CONNECTION_METHODS as Record<string, readonly string[]>)[providerId].includes(
          connectionMethod,
        );
        expect(
          CreateApplicationBodySchema.safeParse({ ...base, providerId, connectionMethod }).success,
          `${providerId} ${connectionMethod}`,
        ).toBe(supported);
      }
    }
  });

  it('requires a host for exactly the IMAP providers', () => {
    for (const providerId of PROVIDER_IDS) {
      const result = CreateApplicationBodySchema.safeParse({
        displayName: 'x',
        providerId,
        connectionMethod: PROVIDER_SUPPORTED_CONNECTION_METHODS[providerId as keyof typeof PROVIDER_SUPPORTED_CONNECTION_METHODS][0],
        clientId: 'c',
        clientSecret: 's',
        imapUsername: 'u',
        gmailPubsubTopicName: 'projects/my-project/topics/mail-bee',
      });
      expect(result.success, providerId).toBe(!IMAP_PROVIDERS.has(providerId));
    }
  });
});

describe('the contracts', () => {
  it('declare every authenticated endpoint under /user and every provider call under /api', () => {
    for (const endpoint of Object.values(userContract)) {
      expect(endpoint.path.startsWith('/user/')).toBe(true);
      expect(endpoint.auth).toBe('access');
    }
    for (const endpoint of Object.values(providerContract)) {
      expect(endpoint.path.startsWith('/api/')).toBe(true);
      expect(endpoint.auth).toBe('public');
    }
  });
});
