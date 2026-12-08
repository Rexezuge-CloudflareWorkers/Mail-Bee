import { useState } from 'react';
import { Activity, AlertTriangle, ChevronDown, KeyRound, Mail, Play, Square, Trash2 } from 'lucide-react';
import { Button, Card, ConfirmDeleteModal, ReadOnlyField } from '@rexezuge/web';
import { formatDateTime, formatRelativeTime, formatRelativeUntil } from '../lib/format';
import { destinationLabel, mailboxStateKind } from '../lib/mailboxState';
import { providerLabel } from '../lib/providers';
import type { ApplicationDto } from '../types';
import type { ShowNotice } from '@rexezuge/web';
import { MailboxDestination } from './MailboxDestination';
import { ForwardedMessages } from './ForwardedMessages';
import type { ForwardedMessagesState } from './ForwardedMessages';
import { MailboxStateBadge } from './ui/Badge';

export type ApplicationActions = {
  busyId: string | null;
  busy: boolean;
  authorize: (applicationId: string) => void;
  startMonitoring: (applicationId: string) => void;
  stopMonitoring: (applicationId: string) => void;
  deleteApplication: (applicationId: string) => void;
};

function MetaItem({ label, value, title }: Readonly<{ label: string; value: string; title?: string }>) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-[var(--color-text-muted)]">{label}</dt>
      <dd className="truncate text-sm text-[var(--color-text-secondary)]" title={title ?? value}>
        {value}
      </dd>
    </div>
  );
}

export function MailboxCard({
  application,
  actions,
  messagesState,
  showNotice,
}: Readonly<{
  application: ApplicationDto;
  actions: ApplicationActions;
  messagesState: ForwardedMessagesState;
  showNotice: ShowNotice;
}>) {
  const [showSetup, setShowSetup] = useState(application.status === 'draft');
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const kind = mailboxStateKind(application);
  const watchActive = (application.watchStatus ?? 'none') === 'active';
  const showMessages = messagesState.applicationId === application.applicationId;
  const busyHere = actions.busyId === application.applicationId;
  const busyElsewhere = actions.busyId !== null && !busyHere;
  const redirectUri = application.oauth2RedirectUri ?? `${location.origin}/api/oauth2/callback/${application.applicationId}`;
  const hasSetupDetails = Boolean(application.oauth2RedirectUri || redirectUri) && (application.status === 'draft' || watchActive);

  const deleteNow = () => {
    setConfirmingDelete(false);
    actions.deleteApplication(application.applicationId);
  };

  return (
    <Card className="flex flex-col gap-4 shadow-[var(--shadow-card)]">
      <div className="flex items-start gap-3">
        <span
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-3)] text-[var(--color-accent)]"
          aria-hidden="true"
        >
          <Mail className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-base font-semibold text-[var(--color-text-primary)]" title={application.displayName}>
            {application.displayName}
          </h3>
          <p className="truncate text-sm text-[var(--color-text-secondary)]" title={application.providerEmail ?? undefined}>
            {application.providerEmail || 'Not connected yet'}
          </p>
        </div>
        <MailboxStateBadge application={application} />
      </div>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
        <MetaItem label="Provider" value={providerLabel(application.providerId)} />
        <MetaItem label="Forwards to" value={destinationLabel(application.forwardingDestination)} />
        <MetaItem
          label="Last forwarded"
          value={application.lastSummaryAt ? formatRelativeTime(application.lastSummaryAt) : 'Nothing yet'}
          title={application.lastSummaryAt ? formatDateTime(application.lastSummaryAt) : undefined}
        />
        {watchActive && application.watchExpiresAt ? (
          <MetaItem
            label="Watch"
            value={formatRelativeUntil(application.watchExpiresAt)}
            title={formatDateTime(application.watchExpiresAt)}
          />
        ) : null}
      </dl>

      {application.lastError && (
        <p className="flex items-start gap-2 rounded-lg bg-[var(--color-error-bg)] px-3 py-2 text-sm text-[var(--color-error-text)]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="break-words">{application.lastError}</span>
        </p>
      )}

      {kind === 'needs-setup' && (
        <p className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-base)] px-3 py-2 text-sm text-[var(--color-text-secondary)]">
          Next step: register the redirect URI below with {providerLabel(application.providerId)}, then authorize Mail-Bee to read this
          mailbox.
        </p>
      )}

      {hasSetupDetails && (
        <div>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setShowSetup((current) => !current)}
            aria-expanded={showSetup}
            className="-ml-2 px-2"
          >
            Setup details
            <ChevronDown className={`h-3.5 w-3.5 transition-transform ${showSetup ? 'rotate-180' : ''}`} aria-hidden="true" />
          </Button>
          {showSetup && (
            <div className="mt-2 grid gap-3">
              {application.status === 'draft' && (
                <ReadOnlyField label="OAuth redirect URI" value={redirectUri} showCopy copyLabel="Copy OAuth redirect URI" />
              )}
              {application.webhookUrl && watchActive && (
                <ReadOnlyField label="Webhook URL" value={application.webhookUrl} showCopy copyLabel="Copy webhook URL" />
              )}
            </div>
          )}
        </div>
      )}

      <MailboxDestination
        applicationId={application.applicationId}
        initialMode={application.forwardingDestination ?? 'email'}
        showNotice={showNotice}
      />

      {showMessages && <ForwardedMessages state={messagesState} mailboxName={application.displayName} />}

      <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-[var(--color-border)] pt-3">
        {application.status === 'draft' && (
          <Button
            variant="primary"
            size="sm"
            loading={busyHere}
            disabled={busyElsewhere}
            onClick={() => actions.authorize(application.applicationId)}
          >
            <KeyRound className="h-4 w-4" aria-hidden="true" />
            Authorize
          </Button>
        )}
        {application.status === 'connected' && !watchActive && (
          <Button
            variant="primary"
            size="sm"
            loading={busyHere}
            disabled={busyElsewhere}
            onClick={() => actions.startMonitoring(application.applicationId)}
          >
            <Play className="h-4 w-4" aria-hidden="true" />
            Start monitoring
          </Button>
        )}
        {watchActive && (
          <Button size="sm" loading={busyHere} disabled={busyElsewhere} onClick={() => actions.stopMonitoring(application.applicationId)}>
            <Square className="h-4 w-4" aria-hidden="true" />
            Stop monitoring
          </Button>
        )}
        <Button
          size="sm"
          disabled={busyElsewhere}
          aria-expanded={showMessages}
          onClick={() => (showMessages ? messagesState.close() : messagesState.open(application.applicationId))}
        >
          <Activity className="h-4 w-4" aria-hidden="true" />
          {showMessages ? 'Hide activity' : 'Activity'}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="ml-auto text-[var(--color-error-text)] hover:bg-[var(--color-error-bg)]"
          disabled={actions.busyId !== null}
          onClick={() => setConfirmingDelete(true)}
        >
          <Trash2 className="h-4 w-4" aria-hidden="true" />
          Delete
        </Button>
      </div>

      {confirmingDelete && (
        <ConfirmDeleteModal
          message={
            <span>
              Delete mailbox “{application.displayName}”? Monitoring for it will stop
              {application.providerEmail ? ` (${application.providerEmail})` : ''} and its forwarding configuration will be removed. This
              cannot be undone.
            </span>
          }
          confirmLabel="Delete mailbox"
          cancelLabel="Cancel"
          ariaLabel={`Confirm deleting ${application.displayName}`}
          onConfirm={deleteNow}
          onCancel={() => setConfirmingDelete(false)}
        />
      )}
    </Card>
  );
}
