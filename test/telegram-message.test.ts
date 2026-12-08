import { describe, expect, it } from 'vitest';
import { buildTelegramText, TELEGRAM_TEXT_LIMIT } from '@mail-bee/provider-clients/telegram';

/**
 * The Telegram notification is a readable excerpt, not the byte-for-byte MIME
 * copy. These pin header decoding, part selection and the 4096-character cap.
 */
describe('buildTelegramText', () => {
  it('renders decoded headers and a plain-text body', () => {
    const raw = [
      'From: =?UTF-8?Q?Caf=C3=A9?= <sender@example.com>',
      'Subject: =?UTF-8?B?SGVsbG8gV29ybGQ=?=',
      'Date: Fri, 27 Nov 2026 01:00:00 +0000',
      'Content-Type: text/plain; charset=utf-8',
      '',
      'Body line one.',
    ].join('\r\n');

    const text = buildTelegramText(raw, 'inbox@example.com');

    expect(text).toContain('New message for inbox@example.com');
    expect(text).toContain('From: Café <sender@example.com>');
    expect(text).toContain('Subject: Hello World');
    expect(text).toContain('Date: Fri, 27 Nov 2026 01:00:00 +0000');
    expect(text).toContain('Body line one.');
  });

  it('prefers the plain part of a multipart message', () => {
    const raw = [
      'Subject: Two parts',
      'Content-Type: multipart/alternative; boundary="part"',
      '',
      '--part',
      'Content-Type: text/html; charset=utf-8',
      '',
      '<p>HTML version</p>',
      '--part',
      'Content-Type: text/plain; charset=utf-8',
      '',
      'Plain version',
      '--part--',
    ].join('\r\n');

    const text = buildTelegramText(raw, 'mailbox');

    expect(text).toContain('Plain version');
    expect(text).not.toContain('HTML version');
  });

  it('converts an HTML-only body to text', () => {
    const raw = ['Subject: HTML', 'Content-Type: text/html; charset=utf-8', '', '<div>Hello <b>there</b></div>'].join('\r\n');
    expect(buildTelegramText(raw, 'mailbox')).toContain('Hello there');
  });

  it('truncates an oversized body with a visible marker', () => {
    const raw = ['Subject: Long', 'Content-Type: text/plain; charset=utf-8', '', 'a'.repeat(8000)].join('\r\n');

    const text = buildTelegramText(raw, 'mailbox');

    expect(text.length).toBeLessThanOrEqual(TELEGRAM_TEXT_LIMIT);
    expect(text).toContain('… [truncated]');
  });

  it('decodes quoted-printable bodies', () => {
    const raw = [
      'Subject: QP',
      'Content-Type: text/plain; charset=utf-8',
      'Content-Transfer-Encoding: quoted-printable',
      '',
      'Caf=C3=A9',
    ].join('\r\n');
    expect(buildTelegramText(raw, 'mailbox')).toContain('Café');
  });
});
