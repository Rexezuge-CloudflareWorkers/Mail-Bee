import { useState, type SyntheticEvent } from 'react';
import { AlertTriangle, ChevronDown, Layers, Mail, Send } from 'lucide-react';
import { Button, Input } from '@rexezuge/web';
import { cn } from '@rexezuge/web';
import type { ShowNotice } from '@rexezuge/web';
import { useMailboxDestination } from '../hooks/useMailboxDestination';
import type { DestinationFormValues } from '../hooks/useMailboxDestination';
import type { DestinationMode } from '../types';
import { Label } from './ui/Label';

const MODE_OPTIONS: ReadonlyArray<{ id: DestinationMode; label: string; Icon: typeof Mail }> = [
  { id: 'email', label: 'Email', Icon: Mail },
  { id: 'telegram', label: 'Telegram', Icon: Send },
  { id: 'both', label: 'Both', Icon: Layers },
];

const MODE_LABELS: Record<DestinationMode, string> = {
  email: 'Email only',
  telegram: 'Telegram only',
  both: 'Email and Telegram',
};

/**
 * Per-mailbox forwarding destination. Kept in its own file so the dashboard
 * composition root stays small as the product grows.
 */
export function MailboxDestination({
  applicationId,
  initialMode,
  showNotice,
}: Readonly<{
  applicationId: string;
  initialMode: DestinationMode;
  showNotice: ShowNotice;
}>) {
  const state = useMailboxDestination({ applicationId, showNotice });
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<DestinationFormValues>({
    destinationMode: initialMode,
    chatId: '',
    botToken: '',
  });

  const toggle = () => {
    if (open) {
      setOpen(false);
      return;
    }
    setOpen(true);
    void state.load().then((loaded) => {
      if (!loaded) return;
      setForm({
        destinationMode: loaded.destinationMode,
        chatId: loaded.telegram?.chatId ?? '',
        botToken: '',
      });
    });
  };

  const submit = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (await state.save(form)) setForm((current) => ({ ...current, botToken: '' }));
  };

  const telegram = state.destination?.telegram;
  const summary: string =
    state.destination?.destinationMode === 'telegram'
      ? `Telegram chat ${telegram?.chatId ?? ''}`
      : state.destination?.destinationMode === 'both'
        ? `Email and Telegram chat ${telegram?.chatId ?? ''}`
        : 'Email only';
  const currentMode: DestinationMode = state.destination?.destinationMode ?? initialMode;
  const SummaryIcon = MODE_OPTIONS.find((option) => option.id === currentMode)?.Icon ?? Mail;

  return (
    <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-base)] px-3 py-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium text-[var(--color-text-primary)]">Forwarding destination</span>
        <Button variant="ghost" size="sm" onClick={toggle} aria-expanded={open}>
          {open ? 'Hide' : 'Configure'}
          <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
        </Button>
      </div>

      {!open && (
        <p className="mt-1 flex items-center gap-2 text-sm text-[var(--color-text-secondary)]">
          <SummaryIcon className="h-4 w-4 shrink-0 text-[var(--color-accent)]" aria-hidden="true" />
          {state.destination ? summary : MODE_LABELS[initialMode]}
        </p>
      )}

      {open && state.loading && <p className="mt-2 text-sm text-[var(--color-text-muted)]">Loading…</p>}

      {open && !state.loading && (
        <form onSubmit={(event) => void submit(event)} className="mt-3 grid gap-3">
          <div className="space-y-1.5">
            <span id={`destination-mode-label-${applicationId}`} className="block text-sm font-medium text-[var(--color-text-secondary)]">
              Deliver to
            </span>
            <div
              role="group"
              aria-labelledby={`destination-mode-label-${applicationId}`}
              className="grid grid-cols-3 gap-1 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-1)] p-1"
            >
              {MODE_OPTIONS.map(({ id, label, Icon }) => {
                const selected = form.destinationMode === id;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setForm({ ...form, destinationMode: id })}
                    className={cn(
                      'inline-flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)]',
                      selected
                        ? 'bg-[var(--color-accent)] text-[var(--color-surface-base)]'
                        : 'text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-3)] hover:text-[var(--color-text-primary)]',
                    )}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    <span className="hidden sm:inline">{label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {form.destinationMode !== 'email' && (
            <>
              <div className="space-y-1.5">
                <Label htmlFor={`telegram-chat-${applicationId}`}>Telegram chat ID</Label>
                <Input
                  id={`telegram-chat-${applicationId}`}
                  value={form.chatId}
                  onChange={(event) => setForm({ ...form, chatId: event.target.value })}
                  placeholder="Numeric chat ID from Telegram"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={`telegram-token-${applicationId}`}>Telegram bot token</Label>
                <Input
                  id={`telegram-token-${applicationId}`}
                  type="password"
                  value={form.botToken}
                  onChange={(event) => setForm({ ...form, botToken: event.target.value })}
                  placeholder={telegram ? 'Leave blank to keep the current token' : 'Token from BotFather'}
                  required={!telegram}
                  autoComplete="off"
                />
              </div>
              <p className="text-sm text-[var(--color-text-muted)]">
                Add your bot to the chat and send it /start first — a bot cannot start a private chat on its own. The token is encrypted and
                never shown again.
              </p>
              {telegram?.lastError && (
                <p className="flex items-start gap-2 rounded-lg bg-[var(--color-error-bg)] px-3 py-2 text-sm text-[var(--color-error-text)]">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Last delivery error: {telegram.lastError}</span>
                </p>
              )}
            </>
          )}

          <div>
            <Button type="submit" variant="primary" size="sm" loading={state.busy}>
              Save destination
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
