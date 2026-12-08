import { useState } from 'react';
import type { ShowNotice } from '@rexezuge/web';
import { api } from '../lib/api';
import { errorMessage } from '../lib/errors';
import type { DestinationMode, MailboxDestinationDto } from '../types';

type UseMailboxDestinationOptions = {
  applicationId: string;
  showNotice: ShowNotice;
};

type DestinationFormValues = {
  destinationMode: DestinationMode;
  chatId: string;
  botToken: string;
};

/**
 * The per-mailbox destination setting. The form is owned by the component;
 * this hook only loads and saves, so opening one card never loads the others.
 */
export function useMailboxDestination({ applicationId, showNotice }: UseMailboxDestinationOptions) {
  const [destination, setDestination] = useState<MailboxDestinationDto | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = async (): Promise<MailboxDestinationDto | null> => {
    setLoading(true);
    try {
      const data = await api.getMailboxDestination({ query: { applicationId } });
      setDestination(data.destination);
      return data.destination;
    } catch (error) {
      showNotice('error', errorMessage(error, 'Unable to load the forwarding destination.'));
      return null;
    } finally {
      setLoading(false);
    }
  };

  const save = async (values: DestinationFormValues): Promise<boolean> => {
    setBusy(true);
    try {
      const body: {
        applicationId: string;
        destinationMode: DestinationMode;
        chatId?: string;
        botToken?: string;
      } = { applicationId, destinationMode: values.destinationMode };
      if (values.destinationMode !== 'email') {
        body.chatId = values.chatId.trim();
        if (values.botToken.trim()) body.botToken = values.botToken.trim();
      }
      const data = await api.saveMailboxDestination({ body });
      setDestination(data.destination);
      showNotice('success', 'Forwarding destination saved.');
      return true;
    } catch (error) {
      showNotice('error', errorMessage(error, 'Unable to save the forwarding destination.'));
      return false;
    } finally {
      setBusy(false);
    }
  };

  return { destination, loading, busy, load, save };
}

export type { DestinationFormValues };
