import type { LabelHTMLAttributes } from 'react';
import { cn } from '@rexezuge/web';

/**
 * This app's label: the kit's `Label` is a tighter `text-xs` caption, this one reads at body size.
 */
export function Label({ className, children, ...props }: Readonly<LabelHTMLAttributes<HTMLLabelElement>>) {
  return (
    <label className={cn('block text-sm text-[var(--color-text-secondary)]', className)} {...props}>
      {children}
    </label>
  );
}
