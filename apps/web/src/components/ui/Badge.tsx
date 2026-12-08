import { Activity, CircleAlert, Clock, KeyRound } from 'lucide-react';
import { Badge } from '@rexezuge/web';
import type { BadgeVariant } from '@rexezuge/web';
import { mailboxStateKind } from '../../lib/mailboxState';
import type { MailboxStateKind } from '../../lib/mailboxState';
import type { ApplicationDto } from '../../types';

const STATE_PRESENTATION: Record<MailboxStateKind, { label: string; variant: BadgeVariant }> = {
  monitoring: { label: 'Monitoring', variant: 'success' },
  'needs-setup': { label: 'Needs authorization', variant: 'warning' },
  paused: { label: 'Not monitoring', variant: 'neutral' },
  error: { label: 'Error', variant: 'error' },
};

const STATE_ICONS: Record<MailboxStateKind, typeof Activity> = {
  monitoring: Activity,
  'needs-setup': KeyRound,
  paused: Clock,
  error: CircleAlert,
};

/**
 * The card's single status pill: icon + label, so the state reads without
 * colour vision and without combining two badges.
 */
export function MailboxStateBadge({ application }: Readonly<{ application: ApplicationDto }>) {
  const kind = mailboxStateKind(application);
  const presentation = STATE_PRESENTATION[kind];
  const Icon = STATE_ICONS[kind];
  return (
    <Badge variant={presentation.variant} className="gap-1.5">
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      {presentation.label}
    </Badge>
  );
}
