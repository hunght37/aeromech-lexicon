import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap transition-colors',
  {
    variants: {
      variant: {
        default: 'border-transparent bg-accent-soft text-accent',
        secondary: 'border-line bg-subtle text-ink',
        outline: 'border-line bg-surface text-muted',
        again: 'border-again/25 bg-again-soft text-again',
        hard: 'border-hard/25 bg-hard-soft text-hard',
        good: 'border-good/25 bg-good-soft text-good',
        easy: 'border-easy/25 bg-easy-soft text-easy',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps): React.JSX.Element {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };
