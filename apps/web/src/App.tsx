import { useState, type SyntheticEvent } from 'react';
import { Inbox, Plus, Search } from 'lucide-react';
import { Button, CurrentUserGate, EmptyState, NoticeBar, useCurrentUser } from '@rexezuge/web';
import type { CurrentUserGateLabels } from '@rexezuge/web';
import type { CurrentUserDto } from '@mail-bee/contracts';
import type { ApplicationFormValues } from './types';
import { apiClient } from './lib/api';
import { initialsFor } from './lib/format';
import { MAILBOX_FILTERS, matchesFilter, matchesSearch } from './lib/mailboxState';
import type { MailboxFilter } from './lib/mailboxState';
import { useForwardedMessages } from './hooks/useForwardedMessages';
import { useNotice } from './hooks/useNotice';
import { useApplications } from './hooks/useApplications';
import { ConnectMailboxModal } from './components/ConnectMailboxModal';
import { MailboxCard } from './components/MailboxCard';
import type { ApplicationActions } from './components/MailboxCard';
import { MailboxSummary } from './components/MailboxSummary';

const NOTICE_STATUS_LABELS = { success: 'Success', error: 'Error' } as const;

const emptyForm: ApplicationFormValues = {
  displayName: '',
  providerId: 'google-gmail',
  clientId: '',
  clientSecret: '',
  gmailPubsubTopicName: '',
};

const GATE_LABELS: CurrentUserGateLabels = {
  loading: 'Loading…',
  unauthorizedTitle: 'Access required',
  unauthorizedMessage: 'You must authenticate with Cloudflare Access to manage your mailboxes.',
  unauthorizedAction: 'Authenticate with Cloudflare Zero Trust',
  errorTitle: 'Unable to load your account.',
  errorMessage: 'We could not check your session. Please try again.',
  retry: 'Retry',
};

function MailboxSkeletons() {
  return (
    <div className="grid gap-5 md:grid-cols-2" role="status" aria-label="Loading mailboxes">
      {[0, 1].map((index) => (
        <div
          key={index}
          className="animate-pulse rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-1)] p-5"
          aria-hidden="true"
        >
          <div className="flex items-center gap-3">
            <div className="h-11 w-11 rounded-xl bg-[var(--color-surface-3)]" />
            <div className="flex-1 space-y-2">
              <div className="h-4 w-1/2 rounded bg-[var(--color-surface-3)]" />
              <div className="h-3 w-2/3 rounded bg-[var(--color-surface-3)]" />
            </div>
            <div className="h-6 w-24 rounded-md bg-[var(--color-surface-3)]" />
          </div>
          <div className="mt-5 grid grid-cols-3 gap-4">
            {[0, 1, 2].map((cell) => (
              <div key={cell} className="space-y-2">
                <div className="h-3 w-2/3 rounded bg-[var(--color-surface-3)]" />
                <div className="h-4 w-full rounded bg-[var(--color-surface-3)]" />
              </div>
            ))}
          </div>
          <div className="mt-6 h-9 w-40 rounded-lg bg-[var(--color-surface-3)]" />
        </div>
      ))}
    </div>
  );
}

/**
 * The session gate is the kit's: only a 401/403 shows the sign-in prompt; a 5xx or a dropped connection shows a
 * retry screen, so a signed-in caller is never sent to Access for a transient failure.
 */
export default function App() {
  const state = useCurrentUser<CurrentUserDto>(apiClient);
  return (
    <CurrentUserGate state={state} labels={GATE_LABELS}>
      {(user) => <Dashboard user={user} />}
    </CurrentUserGate>
  );
}

export function Dashboard({ user }: Readonly<{ user: CurrentUserDto }>) {
  const { notice, showNotice } = useNotice();
  const applications = useApplications({ showNotice });
  const messagesState = useForwardedMessages({ showNotice });
  const [form, setForm] = useState<ApplicationFormValues>(emptyForm);
  const [connectOpen, setConnectOpen] = useState(false);
  const [filter, setFilter] = useState<MailboxFilter>('all');
  const [query, setQuery] = useState('');

  const submitForm = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!(await applications.createApplication(form))) return;
    setForm(emptyForm);
    setConnectOpen(false);
  };

  const actions: ApplicationActions = {
    busy: applications.busy,
    busyId: applications.busyId ?? null,
    authorize: (id) => {
      void applications.authorize(id);
    },
    startMonitoring: (id) => {
      void applications.startMonitoring(id);
    },
    stopMonitoring: (id) => {
      void applications.stopMonitoring(id);
    },
    deleteApplication: (id) => {
      void applications.deleteApplication(id);
    },
  };

  const visible = applications.applications.filter(
    (application) => matchesFilter(application, filter) && matchesSearch(application, query),
  );
  const filtering = filter !== 'all' || query.trim().length > 0;
  const activeFilterLabel = MAILBOX_FILTERS.find((candidate) => candidate.id === filter)?.label ?? 'All';

  return (
    <div className="min-h-screen bg-[var(--color-surface-base)] font-sans text-[var(--color-text-primary)]">
      <header className="sticky top-0 z-40 border-b border-[var(--color-border)] bg-[var(--color-surface-1)]">
        <div className="mx-auto flex w-full max-w-6xl items-center gap-3 px-4 py-3 sm:px-6">
          <img src="/favicon.svg" alt="" className="h-9 w-9 shrink-0" />
          <div className="min-w-0 flex-1">
            <span className="block truncate text-base font-semibold leading-tight text-[var(--color-text-primary)]">Mail-Bee</span>
            <span className="hidden text-xs text-[var(--color-text-muted)] sm:block">Mailbox forwarding</span>
          </div>
          <span className="hidden max-w-64 truncate text-sm text-[var(--color-text-secondary)] lg:block" title={user.email}>
            Forwards to {user.email}
          </span>
          <span className="flex items-center gap-2">
            <span
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--color-accent)] text-xs font-bold text-[var(--color-surface-base)]"
              aria-hidden="true"
            >
              {initialsFor(user.email)}
            </span>
            <span className="max-w-44 truncate text-sm text-[var(--color-text-secondary)] sm:max-w-64" title={user.email}>
              {user.email}
            </span>
          </span>
        </div>
      </header>

      {notice && <NoticeBar notice={notice} statusLabels={NOTICE_STATUS_LABELS} />}

      <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
        <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 max-w-2xl">
            <h1 className="text-2xl font-semibold tracking-tight">Your mailboxes</h1>
            <p className="mt-1 text-sm text-[var(--color-text-secondary)]">
              New mail from a monitored mailbox is forwarded to{' '}
              <span className="font-medium text-[var(--color-text-primary)]">{user.email}</span> — unless that mailbox delivers to Telegram
              instead.
            </p>
          </div>
          <Button variant="primary" onClick={() => setConnectOpen(true)}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Connect mailbox
          </Button>
        </div>

        {applications.loading ? (
          <MailboxSkeletons />
        ) : applications.applications.length === 0 ? (
          <EmptyState
            icon={<Inbox className="h-8 w-8" aria-hidden="true" />}
            message={
              <span className="block space-y-4">
                <span className="block">
                  No mailboxes yet. Connect one, authorize it with your provider, then start monitoring to forward incoming mail to{' '}
                  <span className="font-medium text-[var(--color-text-primary)]">{user.email}</span>.
                </span>
                <span className="flex justify-center">
                  <Button variant="primary" onClick={() => setConnectOpen(true)}>
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Connect mailbox
                  </Button>
                </span>
              </span>
            }
          />
        ) : (
          <div className="space-y-5">
            <MailboxSummary
              applications={applications.applications}
              filter={filter}
              onFilterChange={setFilter}
              query={query}
              onQueryChange={setQuery}
            />

            {visible.length === 0 ? (
              <EmptyState
                icon={<Search className="h-8 w-8" aria-hidden="true" />}
                message={
                  <span className="block space-y-4">
                    <span className="block">
                      No mailboxes match {filtering ? (query.trim() ? `“${query.trim()}”` : activeFilterLabel) : 'this view'}.
                    </span>
                    <span className="flex justify-center">
                      <Button
                        variant="secondary"
                        onClick={() => {
                          setFilter('all');
                          setQuery('');
                        }}
                      >
                        Clear filters
                      </Button>
                    </span>
                  </span>
                }
              />
            ) : (
              <div className="grid items-start gap-5 md:grid-cols-2">
                {visible.map((application) => (
                  <MailboxCard
                    key={application.applicationId}
                    application={application}
                    actions={actions}
                    messagesState={messagesState}
                    showNotice={showNotice}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      <ConnectMailboxModal
        open={connectOpen}
        onClose={() => setConnectOpen(false)}
        form={form}
        setForm={setForm}
        busy={applications.busy}
        onSubmit={(event) => void submitForm(event)}
      />
    </div>
  );
}
