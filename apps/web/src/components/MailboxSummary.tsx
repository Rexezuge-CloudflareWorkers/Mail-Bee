import { Activity, CircleAlert, Inbox, KeyRound, Search } from 'lucide-react';
import { Button, Input } from '@rexezuge/web';
import { cn } from '@rexezuge/web';
import { MAILBOX_FILTERS, mailboxStateKind } from '../lib/mailboxState';
import type { MailboxFilter } from '../lib/mailboxState';
import type { ApplicationDto } from '../types';

type Stat = {
  filter: MailboxFilter;
  label: string;
  value: number;
  Icon: typeof Inbox;
  iconClass: string;
};

function computeStats(applications: ApplicationDto[]): Stat[] {
  const counts = applications.reduce(
    (acc, application) => {
      acc.all += 1;
      const kind = mailboxStateKind(application);
      if (kind === 'monitoring') acc.monitoring += 1;
      if (kind === 'needs-setup') acc['needs-setup'] += 1;
      if (kind === 'error') acc.errors += 1;
      return acc;
    },
    { all: 0, monitoring: 0, 'needs-setup': 0, errors: 0 } satisfies Record<MailboxFilter, number>,
  );

  return [
    { filter: 'all', label: 'Mailboxes', value: counts.all, Icon: Inbox, iconClass: 'text-[var(--color-accent)]' },
    { filter: 'monitoring', label: 'Monitoring', value: counts.monitoring, Icon: Activity, iconClass: 'text-[var(--color-success-text)]' },
    {
      filter: 'needs-setup',
      label: 'Needs setup',
      value: counts['needs-setup'],
      Icon: KeyRound,
      iconClass: 'text-[var(--color-warning-text)]',
    },
    { filter: 'errors', label: 'Errors', value: counts.errors, Icon: CircleAlert, iconClass: 'text-[var(--color-error-text)]' },
  ];
}

/**
 * Account at a glance. The stat tiles double as the status filters, so the
 * numbers and the filtered list can never disagree about what they mean.
 */
export function MailboxSummary({
  applications,
  filter,
  onFilterChange,
  query,
  onQueryChange,
}: Readonly<{
  applications: ApplicationDto[];
  filter: MailboxFilter;
  onFilterChange: (filter: MailboxFilter) => void;
  query: string;
  onQueryChange: (query: string) => void;
}>) {
  const stats = computeStats(applications);

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" role="group" aria-label="Filter mailboxes by status">
        {stats.map(({ filter: statFilter, label, value, Icon, iconClass }) => {
          const selected = filter === statFilter;
          return (
            <button
              key={statFilter}
              type="button"
              aria-pressed={selected}
              onClick={() => onFilterChange(selected && statFilter !== 'all' ? 'all' : statFilter)}
              className={cn(
                'flex items-center gap-3 rounded-xl border bg-[var(--color-surface-1)] px-4 py-3 text-left shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)]',
                selected
                  ? 'border-[var(--color-accent)]'
                  : 'border-[var(--color-border)] hover:border-[var(--color-border-muted)] hover:bg-[var(--color-surface-2)]',
              )}
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--color-surface-3)]">
                <Icon className={`h-4.5 w-4.5 ${iconClass}`} aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block text-lg font-semibold leading-tight text-[var(--color-text-primary)]">{value}</span>
                <span className="block truncate text-xs text-[var(--color-text-muted)]">{label}</span>
              </span>
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Mailbox status filters">
          {MAILBOX_FILTERS.map(({ id, label }) => (
            <Button
              key={id}
              size="sm"
              variant={filter === id ? 'primary' : 'secondary'}
              aria-pressed={filter === id}
              onClick={() => onFilterChange(id)}
            >
              {label}
            </Button>
          ))}
        </div>
        <div className="relative min-w-52 flex-1 sm:max-w-xs">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--color-text-muted)]"
            aria-hidden="true"
          />
          <Input
            type="search"
            aria-label="Search mailboxes"
            placeholder="Search name or address…"
            className="pl-9"
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
          />
        </div>
      </div>
    </div>
  );
}
