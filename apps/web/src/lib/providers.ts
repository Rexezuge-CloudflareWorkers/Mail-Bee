import type { ProviderId } from '../types';

export const providerIds: readonly ProviderId[] = ['google-gmail', 'microsoft-outlook'];

export const providerLabels: Record<ProviderId, string> = {
  'google-gmail': 'Google Gmail',
  'microsoft-outlook': 'Microsoft Outlook',
};

/**
The label for any provider the API can return; the form only offers `providerIds`.
*/
export function providerLabel(providerId: string): string {
  return (providerLabels as Record<string, string>)[providerId] ?? providerId;
}
