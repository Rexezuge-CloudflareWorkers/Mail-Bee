import { useState, type SyntheticEvent } from 'react';
import { Button, Input, Select } from '@rexezuge/web';
import type { ShowNotice } from '@rexezuge/web';
import { useMailboxDestination } from '../hooks/useMailboxDestination';
import type { DestinationFormValues } from '../hooks/useMailboxDestination';
import type { DestinationMode } from '../types';
import { Label } from './ui/Label';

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

  return (
    <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-base)] p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-sm font-medium">Forwarding destination</span>
        <Button variant="ghost" size="sm" onClick={toggle}>
          {open ? 'Hide' : 'Configure'}
        </Button>
      </div>

      {!open && <p className="text-sm text-[var(--color-text-muted)]">{state.destination ? summary : MODE_LABELS[initialMode]}</p>}

      {open && state.loading && <p className="text-sm text-[var(--color-text-muted)]">Loading…</p>}

      {open && !state.loading && (
        <form onSubmit={(event) => void submit(event)} className="grid gap-3">
          <div className="space-y-1.5">
            <Label htmlFor={`destination-mode-${applicationId}`}>Deliver to</Label>
            <Select
              id={`destination-mode-${applicationId}`}
              className="w-full"
              value={form.destinationMode}
              onChange={(event) => setForm({ ...form, destinationMode: event.target.value as DestinationMode })}
            >
              {(Object.keys(MODE_LABELS) as DestinationMode[]).map((mode) => (
                <option key={mode} value={mode}>
                  {MODE_LABELS[mode]}
                </option>
              ))}
            </Select>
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
                />
              </div>
              <p className="text-sm text-[var(--color-text-muted)]">
                Add your bot to the chat and send it /start first — a bot cannot start a private chat on its own. The token is encrypted and
                never shown again.
              </p>
              {telegram?.lastError && <p className="text-sm text-[var(--color-error-text)]">Last delivery error: {telegram.lastError}</p>}
            </>
          )}

          <Button type="submit" variant="primary" size="sm" loading={state.busy}>
            Save destination
          </Button>
        </form>
      )}
    </div>
  );
}
