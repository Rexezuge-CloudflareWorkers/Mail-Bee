import { createMemoryD1 } from '@rexezuge/testing';
import { describe, expect, it } from 'vitest';
import { TelegramOutcomeDAO } from '@mail-bee/backend-data/dao';

/**
 * One processed_messages row per message, two independent channel outcomes.
 * These pin how the overall status reacts to the Telegram result.
 */
const row = (overrides: Record<string, unknown> = {}) => ({
  processed_message_id: 'pm-1',
  application_id: 'app-1',
  provider_id: 'google-gmail',
  provider_message_id: 'msg-1',
  provider_thread_id: null,
  provider_stable_message_fingerprint: null,
  status: 'processing',
  summary_sent_at: null,
  error_message: null,
  telegram_status: null,
  telegram_error_message: null,
  telegram_sent_at: null,
  created_at: 1,
  updated_at: 1,
  ...overrides,
});

function daoFor(existing: Record<string, unknown>) {
  const memory = createMemoryD1();
  memory.when(/FROM processed_messages/, { first: existing });
  memory.when(/UPDATE processed_messages/, { changes: 1 });
  return { dao: new TelegramOutcomeDAO(memory.asD1<D1Database>()), memory };
}

describe('TelegramOutcomeDAO.mark', () => {
  it('marks a Telegram-only message forwarded', async () => {
    const { dao, memory } = daoFor(row());
    expect(await dao.mark('app-1', 'msg-1', 'sent', null, 'telegram')).toBe(true);
    const [call] = memory.callsMatching(/UPDATE processed_messages/);
    expect(call.params[0]).toBe('summarized');
    expect(call.params[3]).toBe('sent');
    expect(call.params[6]).toBeGreaterThan(0);
  });

  it('keeps an email failure visible when Telegram succeeds in both mode', async () => {
    const { dao, memory } = daoFor(row({ status: 'error', error_message: 'send:E_RATE_LIMIT_EXCEEDED' }));
    await dao.mark('app-1', 'msg-1', 'sent', null, 'both');
    const [call] = memory.callsMatching(/UPDATE processed_messages/);
    expect(call.params[0]).toBe('error');
    expect(call.params[2]).toBe('send:E_RATE_LIMIT_EXCEEDED');
    expect(call.params[3]).toBe('sent');
  });

  it('records a Telegram failure beside a successful email delivery', async () => {
    const { dao, memory } = daoFor(row({ status: 'summarized', summary_sent_at: 12 }));
    await dao.mark('app-1', 'msg-1', 'failed', 'send:E_TELEGRAM_HTTP_400', 'both');
    const [call] = memory.callsMatching(/UPDATE processed_messages/);
    expect(call.params[0]).toBe('summarized');
    expect(call.params[2]).toBeNull();
    expect(call.params[3]).toBe('failed');
    expect(call.params[4]).toBe('telegram:send:E_TELEGRAM_HTTP_400');
  });

  it('fails a Telegram-only message when Telegram fails', async () => {
    const { dao, memory } = daoFor(row());
    await dao.mark('app-1', 'msg-1', 'failed', 'send:E_TELEGRAM_API', 'telegram');
    const [call] = memory.callsMatching(/UPDATE processed_messages/);
    expect(call.params[0]).toBe('error');
    expect(call.params[2]).toBe('telegram:send:E_TELEGRAM_API');
  });

  it('never overwrites an already sent Telegram outcome', async () => {
    const { dao, memory } = daoFor(row({ telegram_status: 'sent' }));
    expect(await dao.mark('app-1', 'msg-1', 'failed', 'send:E_TELEGRAM_API', 'both')).toBe(false);
    expect(memory.callsMatching(/UPDATE processed_messages/)).toHaveLength(0);
  });
});
