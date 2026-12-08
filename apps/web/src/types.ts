import type {
  ApplicationDto as ContractApplicationDto,
  MailboxDestinationDto as ContractMailboxDestinationDto,
  ProcessedMessageDto,
} from '@mail-bee/contracts';

/**
 * The wire shapes are the contract's (`@mail-bee/contracts`), so a renamed field
 * fails typecheck here instead of in a browser. The SPA only creates Gmail and
 * Outlook mailboxes, so the form narrows the provider to those two.
 */
export type ProviderId = 'google-gmail' | 'microsoft-outlook';

export type ApplicationStatus = ContractApplicationDto['status'];

export type ApplicationDto = ContractApplicationDto;

export type ForwardedMessageDto = ProcessedMessageDto;

export type MailboxDestinationDto = ContractMailboxDestinationDto;

export type DestinationMode = MailboxDestinationDto['destinationMode'];

export type ApplicationFormValues = {
  displayName: string;
  providerId: ProviderId;
  clientId: string;
  clientSecret: string;
  gmailPubsubTopicName: string;
};
