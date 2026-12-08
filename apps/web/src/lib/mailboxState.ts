import type { ApplicationDto } from '../types';

export type MailboxStateKind = 'monitoring' | 'needs-setup' | 'paused' | 'error';

export type MailboxFilter = 'all' | 'monitoring' | 'needs-setup' | 'errors';

export const MAILBOX_FILTERS: ReadonlyArray<{ id: MailboxFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'monitoring', label: 'Monitoring' },
  { id: 'needs-setup', label: 'Needs setup' },
  { id: 'errors', label: 'Errors' },
];

/**
 * The one status a mailbox card leads with. The connection status and the
 * watch status used to render as two independent badges, leaving the reader
 * to combine them; this folds them — plus any recorded error — into the
 * single state that decides what the card asks the user to do next.
 */
export function mailboxStateKind(application: ApplicationDto): MailboxStateKind {
  if (application.lastError || application.status === 'error') return 'error';
  if (application.status === 'draft') return 'needs-setup';
  if ((application.watchStatus ?? 'none') === 'active') return 'monitoring';
  return 'paused';
}

export function matchesFilter(application: ApplicationDto, filter: MailboxFilter): boolean {
  if (filter === 'all') return true;
  const kind = mailboxStateKind(application);
  return filter === 'errors' ? kind === 'error' : kind === filter;
}

export function matchesSearch(application: ApplicationDto, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return [application.displayName, application.providerEmail ?? '', application.providerId].some((value) =>
    value.toLowerCase().includes(needle),
  );
}

export function destinationLabel(mode: ApplicationDto['forwardingDestination']): string {
  switch (mode) {
    case 'telegram': {
      return 'Telegram only';
    }
    case 'both': {
      return 'Email and Telegram';
    }
    default: {
      return 'Email only';
    }
  }
}
