import { Badge } from '@rexezuge/web';
import type { BadgeVariant } from '@rexezuge/web';
import type { ApplicationStatus } from '../../types';

function titleCase(status: string): string {
  return status.charAt(0).toUpperCase() + status.slice(1);
}

function statusVariant(status: string): BadgeVariant {
  switch (status) {
    case 'connected':
    case 'active': {
      return 'success';
    }
    case 'error': {
      return 'error';
    }
    case 'draft':
    case 'stopped': {
      return 'warning';
    }
    default: {
      return 'neutral';
    }
  }
}

export function ConnectionBadge({ status }: Readonly<{ status: ApplicationStatus }>) {
  return <Badge variant={statusVariant(status)}>{titleCase(status)}</Badge>;
}

export function WatchBadge({ status }: Readonly<{ status: string }>) {
  return <Badge variant={statusVariant(status)}>{status === 'none' ? 'Not monitoring' : titleCase(status)}</Badge>;
}
