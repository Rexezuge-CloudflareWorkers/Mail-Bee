import { useState } from 'react';
import type { ShowNotice } from '@rexezuge/web';
import { api } from '../lib/api';
import { errorMessage } from '../lib/errors';
import type { ForwardedMessageDto } from '../types';

type UseForwardedMessagesOptions = {
  showNotice: ShowNotice;
};

export function useForwardedMessages({ showNotice }: UseForwardedMessagesOptions) {
  const [applicationId, setApplicationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ForwardedMessageDto[]>([]);
  const [nextCursor, setNextCursor] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const load = async (id: string, cursor?: string): Promise<void> => {
    const append = cursor !== undefined;
    if (append) {
      setLoadingMore(true);
    } else {
      setLoading(true);
    }
    try {
      const data = await api.listProcessedMessages({ query: { applicationId: id, ...(cursor && { cursor }) } });
      setMessages((current) => (append ? [...current, ...data.messages] : data.messages));
      setNextCursor(data.nextCursor);
    } catch (error) {
      showNotice('error', errorMessage(error, 'Unable to load forwarded messages.'));
    } finally {
      if (append) {
        setLoadingMore(false);
      } else {
        setLoading(false);
      }
    }
  };

  const open = (id: string) => {
    setApplicationId(id);
    setMessages([]);
    setNextCursor(undefined);
    void load(id);
  };

  const loadMore = () => {
    if (applicationId && nextCursor && !loadingMore) void load(applicationId, nextCursor);
  };

  const close = () => {
    setApplicationId(null);
    setMessages([]);
    setNextCursor(undefined);
  };

  return { applicationId, messages, loading, loadingMore, nextCursor, open, close, loadMore };
}
