import { describe, expect, it } from 'vitest';
import { formatRelativeTime, formatRelativeUntil, initialsFor, toDate, truncateIdentifier } from './format';

const NOW = Date.parse('2026-12-08T12:00:00Z');
const seconds = (iso: string) => Math.floor(Date.parse(iso) / 1000);

describe('formatDate helpers', () => {
  it('treats API timestamps as unix seconds, not milliseconds', () => {
    expect(toDate(seconds('2026-12-08T12:00:00Z')).toISOString()).toBe('2026-12-08T12:00:00.000Z');
  });

  it('renders recent times relatively', () => {
    expect(formatRelativeTime(seconds('2026-12-08T11:59:30Z'), NOW)).toBe('just now');
    expect(formatRelativeTime(seconds('2026-12-08T11:30:00Z'), NOW)).toBe('30m ago');
    expect(formatRelativeTime(seconds('2026-12-08T09:00:00Z'), NOW)).toBe('3h ago');
    expect(formatRelativeTime(seconds('2026-12-06T12:00:00Z'), NOW)).toBe('2d ago');
  });

  it('renders watch expiry as a countdown', () => {
    expect(formatRelativeUntil(seconds('2026-12-15T12:00:00Z'), NOW)).toBe('expires in 7d');
    expect(formatRelativeUntil(seconds('2026-12-08T11:00:00Z'), NOW)).toBe('expired');
  });

  it('truncates long identifiers and builds avatar initials', () => {
    expect(truncateIdentifier('123e4567-e89b-12d3-a456-426614174000')).toBe('123e4567…4000');
    expect(truncateIdentifier('short')).toBe('short');
    expect(initialsFor('me@example.com')).toBe('ME');
    expect(initialsFor('Inbox')).toBe('IN');
  });
});
