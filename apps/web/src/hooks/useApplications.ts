import { useCallback, useEffect, useState } from 'react';
import type { ShowNotice } from '@rexezuge/web';
import { api } from '../lib/api';
import { errorMessage } from '../lib/errors';
import type { ApplicationDto, ApplicationFormValues } from '../types';

type UseApplicationsOptions = {
  showNotice: ShowNotice;
};

export function useApplications({ showNotice }: UseApplicationsOptions) {
  const [applications, setApplications] = useState<ApplicationDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  // The mailbox an action is in flight for, so one card spinning does not
  // freeze every other card's buttons.
  const [busyId, setBusyId] = useState<string | null>(null);
  const busy = creating || busyId !== null;

  const loadApplications = useCallback(async () => {
    try {
      const data = await api.listApplications();
      setApplications(data.applications);
    } catch (error) {
      showNotice('error', errorMessage(error, 'Unable to load mailboxes.'));
    } finally {
      setLoading(false);
    }
  }, [showNotice]);

  useEffect(() => {
    // Initial fetch is the external-system read this effect synchronizes; both
    // state updates happen after the network request resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadApplications();
  }, [loadApplications]);

  const createApplication = async (values: ApplicationFormValues): Promise<boolean> => {
    setCreating(true);
    try {
      const topic = values.gmailPubsubTopicName.trim();
      const gmailOptions = values.providerId === 'google-gmail' && topic ? { gmailPubsubTopicName: topic } : {};
      const body = {
        displayName: values.displayName.trim(),
        providerId: values.providerId,
        connectionMethod: 'oauth2' as const,
        clientId: values.clientId.trim(),
        clientSecret: values.clientSecret.trim(),
        ...gmailOptions,
      };
      const { application } = await api.createApplication({ body });
      setApplications((current) => [...current, application]);
      showNotice('success', `Mailbox "${application.displayName}" created.`);
      return true;
    } catch (error) {
      showNotice('error', errorMessage(error, 'Unable to create mailbox.'));
      return false;
    } finally {
      setCreating(false);
    }
  };

  const deleteApplication = async (applicationId: string) => {
    setBusyId(applicationId);
    try {
      await api.deleteApplication({ query: { applicationId } });
      setApplications((current) => current.filter((app) => app.applicationId !== applicationId));
      showNotice('success', 'Mailbox deleted.');
    } catch (error) {
      showNotice('error', errorMessage(error, 'Unable to delete mailbox.'));
    } finally {
      setBusyId(null);
    }
  };

  const authorize = async (applicationId: string) => {
    setBusyId(applicationId);
    try {
      const data = await api.createOAuth2Authorization({ body: { applicationId } });
      location.assign(data.authorizationUrl);
    } catch (error) {
      showNotice('error', errorMessage(error, 'Unable to start OAuth2 authorization.'));
      setBusyId(null);
    }
  };

  const startMonitoring = async (applicationId: string) => {
    setBusyId(applicationId);
    try {
      const data = await api.startApplicationWatch({ body: { applicationId } });
      showNotice('success', `Monitoring started. Webhook: ${data.webhookUrl}`);
      await loadApplications();
    } catch (error) {
      showNotice('error', errorMessage(error, 'Unable to start monitoring.'));
    } finally {
      setBusyId(null);
    }
  };

  const stopMonitoring = async (applicationId: string) => {
    setBusyId(applicationId);
    try {
      await api.stopApplicationWatch({ body: { applicationId } });
      showNotice('success', 'Monitoring stopped.');
      await loadApplications();
    } catch (error) {
      showNotice('error', errorMessage(error, 'Unable to stop monitoring.'));
    } finally {
      setBusyId(null);
    }
  };

  return {
    applications,
    loading,
    busy,
    busyId,
    createApplication,
    deleteApplication,
    authorize,
    startMonitoring,
    stopMonitoring,
  };
}
