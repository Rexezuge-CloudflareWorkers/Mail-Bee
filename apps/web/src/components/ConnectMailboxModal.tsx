import { useState, type SyntheticEvent } from 'react';
import { Eye, EyeOff, Lock, MailPlus, X } from 'lucide-react';
import { Button, Input, ModalShell, Select } from '@rexezuge/web';
import type { ApplicationFormValues } from '../types';
import { providerIds, providerLabels } from '../lib/providers';
import { Label } from './ui/Label';

const PROVIDER_HELP: Record<ApplicationFormValues['providerId'], string> = {
  'google-gmail':
    'Create an OAuth2 client in Google Cloud Console, then add the redirect URI shown on the mailbox card after saving. The Pub/Sub topic is the one your watch notifications publish to.',
  'microsoft-outlook':
    'Register an app in Microsoft Entra ID, then add the redirect URI shown on the mailbox card after saving with your client secret from Certificates & secrets.',
};

export function ConnectMailboxModal({
  open,
  onClose,
  form,
  setForm,
  busy,
  onSubmit,
}: Readonly<{
  open: boolean;
  onClose: () => void;
  form: ApplicationFormValues;
  setForm: (form: ApplicationFormValues) => void;
  busy: boolean;
  onSubmit: (event: SyntheticEvent<HTMLFormElement>) => void;
}>) {
  const [showSecret, setShowSecret] = useState(false);

  if (!open) return null;

  const close = () => {
    setShowSecret(false);
    onClose();
  };

  return (
    <ModalShell onClose={close} ariaLabel="Connect mailbox" closeLabel="Close connect mailbox dialog" widthClass="w-full max-w-xl">
      <div className="max-h-[90vh] overflow-y-auto p-6">
        <div className="mb-5 flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-3)] text-[var(--color-accent)]">
            <MailPlus className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-semibold text-[var(--color-text-primary)]">Connect mailbox</h2>
            <p className="text-sm text-[var(--color-text-secondary)]">
              Use your own OAuth2 client. Mail-Bee forwards new messages only — it never sends as your mailbox.
            </p>
          </div>
          <Button variant="ghost" size="sm" onClick={close} aria-label="Close connect mailbox dialog" className="-mr-2 -mt-1 shrink-0 px-2">
            <X className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>

        <form onSubmit={onSubmit} className="grid gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="displayName">Display name</Label>
              <Input
                id="displayName"
                value={form.displayName}
                onChange={(event) => setForm({ ...form, displayName: event.target.value })}
                placeholder="My inbox"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="providerId">Provider</Label>
              <Select
                id="providerId"
                className="w-full"
                value={form.providerId}
                onChange={(event) => setForm({ ...form, providerId: event.target.value as ApplicationFormValues['providerId'] })}
              >
                {providerIds.map((providerId) => (
                  <option key={providerId} value={providerId}>
                    {providerLabels[providerId]}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="clientId">OAuth2 client ID</Label>
            <Input
              id="clientId"
              value={form.clientId}
              onChange={(event) => setForm({ ...form, clientId: event.target.value })}
              placeholder="Client ID from your provider"
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="clientSecret">OAuth2 client secret</Label>
            <div className="flex gap-2">
              <Input
                id="clientSecret"
                type={showSecret ? 'text' : 'password'}
                className="flex-1"
                value={form.clientSecret}
                onChange={(event) => setForm({ ...form, clientSecret: event.target.value })}
                placeholder="Client secret from your provider"
                required
                autoComplete="off"
              />
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="shrink-0"
                aria-label={showSecret ? 'Hide client secret' : 'Show client secret'}
                aria-pressed={showSecret}
                onClick={() => setShowSecret((current) => !current)}
              >
                {showSecret ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
              </Button>
            </div>
            <p className="flex items-center gap-1.5 text-xs text-[var(--color-text-muted)]">
              <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Encrypted at rest and never shown again.
            </p>
          </div>

          {form.providerId === 'google-gmail' && (
            <div className="space-y-1.5">
              <Label htmlFor="gmailPubsubTopicName">Gmail Pub/Sub topic name</Label>
              <Input
                id="gmailPubsubTopicName"
                value={form.gmailPubsubTopicName}
                onChange={(event) => setForm({ ...form, gmailPubsubTopicName: event.target.value })}
                placeholder="projects/your-project/topics/your-topic"
                required
              />
            </div>
          )}

          <p className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-base)] px-3 py-2 text-sm text-[var(--color-text-secondary)]">
            {PROVIDER_HELP[form.providerId]}
          </p>

          <div className="flex flex-wrap justify-end gap-2 pt-1">
            <Button type="button" variant="ghost" onClick={close} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={busy}>
              Add mailbox
            </Button>
          </div>
        </form>
      </div>
    </ModalShell>
  );
}
