import { Activity, CircleAlert, Clock, Inbox, Loader2, MailCheck, SkipForward, X } from 'lucide-react';
import { Badge, Button, EmptyState, LoadingSpinner } from '@rexezuge/web';
import type { BadgeVariant } from '@rexezuge/web';
import { formatDateTime, formatRelativeTime, truncateIdentifier } from '../lib/format';
import type { ForwardedMessageDto } from '../types';

export type ForwardedMessagesState = {
  applicationId: string | null;
  messages: ForwardedMessageDto[];
  loading: boolean;
  loadingMore?: boolean;
  nextCursor?: string;
  open: (applicationId: string) => void;
  close: () => void;
  loadMore?: () => void;
};

const STATUS_PRESENTATION: Record<ForwardedMessageDto['status'], { label: string; variant: BadgeVariant; Icon: typeof MailCheck }> = {
  summarized: { label: 'Forwarded', variant: 'success', Icon: MailCheck },
  processing: { label: 'Processing', variant: 'info', Icon: Loader2 },
  skipped: { label: 'Skipped', variant: 'neutral', Icon: SkipForward },
  error: { label: 'Error', variant: 'error', Icon: CircleAlert },
};

function MessageRow({ message }: Readonly<{ message: ForwardedMessageDto }>) {
  const presentation = STATUS_PRESENTATION[message.status];
  const Icon = presentation.Icon;
  const spinner = message.status === 'processing';

  return (
    <li className="flex gap-3 px-3 py-2.5">
      <span
        className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[var(--color-border)] bg-[var(--color-surface-2)]"
        aria-hidden="true"
      >
        <Icon className={`h-3.5 w-3.5 ${spinner ? 'animate-spin' : ''}`} aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span
            className="min-w-0 flex-1 truncate text-sm font-medium text-[var(--color-text-primary)]"
            title={message.subject ?? undefined}
          >
            {message.subject || '(No subject)'}
          </span>
          <Badge variant={presentation.variant}>{presentation.label}</Badge>
          {message.telegramStatus && (
            <Badge variant={message.telegramStatus === 'sent' ? 'success' : message.telegramStatus === 'failed' ? 'error' : 'neutral'}>
              Telegram {message.telegramStatus}
            </Badge>
          )}
        </div>
        <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--color-text-secondary)]">
          {message.sender ? <span className="truncate">{message.sender}</span> : null}
          <span className="font-mono text-[var(--color-text-muted)]" title={message.providerMessageId}>
            {truncateIdentifier(message.providerMessageId)}
          </span>
          <span className="inline-flex items-center gap-1 text-[var(--color-text-muted)]" title={formatDateTime(message.createdAt)}>
            <Clock className="h-3 w-3" aria-hidden="true" />
            {formatRelativeTime(message.createdAt)}
          </span>
        </p>
        {message.errorMessage && <p className="break-words text-xs text-[var(--color-error-text)]">{message.errorMessage}</p>}
        {message.telegramErrorMessage && (
          <p className="break-words text-xs text-[var(--color-error-text)]">Telegram: {message.telegramErrorMessage}</p>
        )}
      </div>
    </li>
  );
}

/**
 * One mailbox's forwarding log. Rendered inside its card; the subject/sender
 * headline is why the API now records the original headers — the provider id
 * alone gave the owner nothing recognizable to find.
 */
export function ForwardedMessages({ state, mailboxName }: Readonly<{ state: ForwardedMessagesState; mailboxName: string }>) {
  return (
    <section
      aria-label={`Forwarded messages for ${mailboxName}`}
      className="overflow-hidden rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-base)]"
    >
      <div className="flex items-center justify-between gap-2 border-b border-[var(--color-border)] px-3 py-2">
        <h3 className="flex items-center gap-2 text-sm font-medium text-[var(--color-text-primary)]">
          <Activity className="h-4 w-4 text-[var(--color-accent)]" aria-hidden="true" />
          Forwarded messages
        </h3>
        <Button variant="ghost" size="sm" onClick={state.close} aria-label="Hide forwarded messages" className="px-2">
          <X className="h-4 w-4" aria-hidden="true" />
          Hide
        </Button>
      </div>

      {state.loading ? (
        <div className="px-3 py-6">
          <LoadingSpinner label="Loading forwarded messages" />
        </div>
      ) : state.messages.length === 0 ? (
        <EmptyState
          icon={<Inbox className="h-6 w-6" aria-hidden="true" />}
          message={<span>No forwarded messages yet for {mailboxName}.</span>}
        />
      ) : (
        <>
          <ul className="divide-y divide-[var(--color-border)]">
            {state.messages.map((message) => (
              <MessageRow key={message.processedMessageId} message={message} />
            ))}
          </ul>
          {state.nextCursor && state.loadMore && (
            <div className="border-t border-[var(--color-border)] px-3 py-2.5 text-center">
              <Button variant="secondary" size="sm" loading={state.loadingMore} onClick={state.loadMore}>
                Load more
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
