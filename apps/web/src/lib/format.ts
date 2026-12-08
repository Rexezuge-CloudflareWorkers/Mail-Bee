/**
 * Display formatting for the dashboard. The API speaks unix *seconds* (every
 * D1 timestamp in this repo), so `Date` inputs are converted here — handing
 * seconds straight to `new Date()` renders 1970, which is how the old log
 * dates looked. Values that already look like milliseconds are left alone.
 */
export function toDate(unixTimestamp: number): Date {
  const milliseconds = unixTimestamp > 100_000_000_000 ? unixTimestamp : unixTimestamp * 1000;
  return new Date(milliseconds);
}

export function formatDateTime(unixTimestamp: number): string {
  return toDate(unixTimestamp).toLocaleString();
}

export function formatRelativeTime(unixTimestamp: number, now: number = Date.now()): string {
  const diffSeconds = Math.max(0, Math.floor((now - toDate(unixTimestamp).getTime()) / 1000));
  if (diffSeconds < 45) return 'just now';
  if (diffSeconds < 3600) return `${Math.max(1, Math.floor(diffSeconds / 60))}m ago`;
  if (diffSeconds < 86_400) return `${Math.floor(diffSeconds / 3600)}h ago`;
  if (diffSeconds < 2_592_000) return `${Math.floor(diffSeconds / 86_400)}d ago`;
  return toDate(unixTimestamp).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export function formatRelativeUntil(unixTimestamp: number, now: number = Date.now()): string {
  const diffSeconds = Math.floor((toDate(unixTimestamp).getTime() - now) / 1000);
  if (diffSeconds <= 0) return 'expired';
  if (diffSeconds < 3600) return `expires in ${Math.max(1, Math.floor(diffSeconds / 60))}m`;
  if (diffSeconds < 86_400) return `expires in ${Math.floor(diffSeconds / 3600)}h`;
  return `expires in ${Math.floor(diffSeconds / 86_400)}d`;
}

export function truncateIdentifier(value: string): string {
  return value.length > 18 ? `${value.slice(0, 8)}…${value.slice(-4)}` : value;
}

export function initialsFor(value: string): string {
  const parts = value.split(/[^a-z0-9]+/i).filter(Boolean);
  const initials = (parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? parts[0]?.[1] ?? '');
  return (initials || value.slice(0, 2)).toUpperCase();
}
