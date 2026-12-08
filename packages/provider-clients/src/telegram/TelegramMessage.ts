import { convert } from 'html-to-text';

/**
 * Best-effort plain-text rendering of a stored RFC 5322 message for Telegram.
 *
 * Unlike the email path, this is a notification, not an archival copy: the
 * header block and a body excerpt are rendered as plain text and truncated to
 * the Bot API's 4096-character limit. Attachments stay on the email channel.
 */
const TELEGRAM_TEXT_LIMIT = 4096;
const TRUNCATION_MARKER = '… [truncated]';

interface MimeFields {
  [name: string]: string;
}

function findSeparator(raw: string): { headerText: string; body: string } {
  const crlf: number = raw.indexOf('\r\n\r\n');
  const lf: number = raw.indexOf('\n\n');
  if (crlf === -1 && lf === -1) return { headerText: '', body: raw };
  if (crlf !== -1 && (lf === -1 || crlf <= lf)) return { headerText: raw.slice(0, crlf), body: raw.slice(crlf + 4) };
  return { headerText: raw.slice(0, lf), body: raw.slice(lf + 2) };
}

function parseFields(headerText: string): MimeFields {
  const fields: MimeFields = {};
  let current: string | undefined;
  for (const line of headerText.split(/\r?\n/)) {
    if (/^[ \t]/.test(line) && current) {
      fields[current] = `${fields[current]} ${line.trim()}`;
      continue;
    }
    const colon: number = line.indexOf(':');
    if (colon <= 0) continue;
    current = line.slice(0, colon).trim().toLowerCase();
    fields[current] = line.slice(colon + 1).trim();
  }
  return fields;
}

function decodeBytes(bytes: Uint8Array, charset: string): string {
  try {
    return new TextDecoder(charset).decode(bytes);
  } catch {
    return new TextDecoder().decode(bytes);
  }
}

function decodeBase64(value: string): string {
  const compact: string = value.replaceAll(/\s/g, '');
  const binary: string = atob(compact);
  const bytes: Uint8Array = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return decodeBytes(bytes, 'utf8');
}

function decodeQuotedPrintable(value: string): string {
  const bytes: number[] = [];
  const encoder: TextEncoder = new TextEncoder();
  for (let index = 0; index < value.length; index += 1) {
    const token: string = value.slice(index, index + 1);
    if (token === '=' && /^[0-9a-f]{2}$/i.test(value.slice(index + 1, index + 3))) {
      bytes.push(Number.parseInt(value.slice(index + 1, index + 3), 16));
      index += 2;
    } else if (token === '=' && (value[index + 1] === '\r' || value[index + 1] === '\n')) {
      if (value[index + 1] === '\r' && value[index + 2] === '\n') index += 2;
      else index += 1;
    } else {
      bytes.push(...encoder.encode(token));
    }
  }
  return decodeBytes(new Uint8Array(bytes), 'utf8');
}

function decodeEncodedWords(value: string): string {
  return value.replaceAll(/=\?([^?]+)\?([bq])\?([^?]*)\?=/gi, (_match: string, charset: string, encoding: string, text: string) => {
    if (encoding.toLowerCase() === 'b') {
      const binary: string = atob(text.replaceAll('_', '/').replaceAll('-', '+'));
      const bytes: Uint8Array = new Uint8Array(binary.length);
      for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
      return decodeBytes(bytes, charset);
    }
    const encoder: TextEncoder = new TextEncoder();
    const quoted: string = text.replaceAll('_', ' ');
    const bytes: number[] = [];
    for (let index = 0; index < quoted.length; index += 1) {
      if (quoted[index] === '=' && /^[0-9a-f]{2}$/i.test(quoted.slice(index + 1, index + 3))) {
        bytes.push(Number.parseInt(quoted.slice(index + 1, index + 3), 16));
        index += 2;
      } else {
        bytes.push(...encoder.encode(quoted[index]));
      }
    }
    return decodeBytes(new Uint8Array(bytes), charset);
  });
}

function decodeTransferEncoding(value: string, encoding: string | undefined): string {
  const normalized: string = (encoding ?? '').trim().toLowerCase();
  if (normalized === 'base64') return decodeBase64(value);
  if (normalized === 'quoted-printable') return decodeQuotedPrintable(value);
  return value;
}

function decodePart(headerText: string, body: string): { contentType: string; text: string } | null {
  const fields: MimeFields = parseFields(headerText);
  const contentType: string = (fields['content-type'] ?? 'text/plain').toLowerCase();
  if (!contentType.startsWith('text/')) return null;
  const text: string = decodeTransferEncoding(body, fields['content-transfer-encoding']);
  return { contentType, text: contentType.startsWith('text/html') ? convert(text) : text };
}

function selectBody(headerText: string, body: string): string {
  const fields: MimeFields = parseFields(headerText);
  const contentType: string = (fields['content-type'] ?? '').toLowerCase();
  const boundary: string | undefined = /boundary="?([^";\r\n]+)"?/i.exec(contentType)?.[1];
  if (!boundary) {
    const part: { contentType: string; text: string } | null = decodePart(headerText, body);
    return part?.text ?? body;
  }

  let plain: string | undefined;
  let html: string | undefined;
  for (const segment of body.split(`--${boundary}`).slice(1)) {
    if (segment.startsWith('--')) break;
    const split: { headerText: string; body: string } = findSeparator(segment);
    const part: { contentType: string; text: string } | null = decodePart(split.headerText, split.body);
    if (!part) continue;
    if (part.contentType.startsWith('text/plain')) plain ??= part.text;
    else if (part.contentType.startsWith('text/html')) html ??= part.text;
  }
  return plain ?? html ?? body;
}

function oneLine(value: string): string {
  // Control characters in a header would break the plain-text layout, so they
  // are replaced without a control-character regexp (which lint forbids).
  const cleaned: string = [...value]
    .map((character: string) => (character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127 ? ' ' : character))
    .join('');
  return cleaned.replaceAll(/\s+/g, ' ').trim();
}

/**
 * Builds the text sent to `sendMessage`. The body is trimmed to whatever room
 * is left in the 4096-character budget, so an oversized message is still
 * delivered with a visible truncation marker rather than rejected by Telegram.
 */
function buildTelegramText(raw: string, mailbox: string): string {
  const split: { headerText: string; body: string } = findSeparator(raw);
  const fields: MimeFields = parseFields(split.headerText);
  const header: string = [
    `New message for ${oneLine(mailbox)}`,
    `From: ${oneLine(decodeEncodedWords(fields.from ?? 'unknown'))}`,
    `Subject: ${oneLine(decodeEncodedWords(fields.subject ?? '(no subject)'))}`,
    `Date: ${oneLine(fields.date ?? 'unknown')}`,
  ].join('\n');
  const prefix: string = `${header}\n\n`;
  const body: string = selectBody(split.headerText, split.body).replaceAll('\r\n', '\n').trim();
  const available: number = TELEGRAM_TEXT_LIMIT - prefix.length;
  if (available <= 0) return prefix.slice(0, TELEGRAM_TEXT_LIMIT);
  const excerpt: string =
    body.length + TRUNCATION_MARKER.length <= available
      ? body
      : `${body.slice(0, Math.max(0, available - TRUNCATION_MARKER.length))}${TRUNCATION_MARKER}`;
  return `${prefix}${excerpt}`;
}

export { TELEGRAM_TEXT_LIMIT, buildTelegramText };
