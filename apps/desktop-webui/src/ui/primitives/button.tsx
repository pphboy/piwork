import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../cn.js';

export const buttonVariants = cva('button ui-button focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50 disabled:cursor-not-allowed', {
  variants: {
    variant: {
      primary: 'primary', secondary: 'ui-secondary',
      outline: '', ghost: 'ghost',
      destructive: 'danger-solid', link: 'ui-link',
    },
    size: { sm: 'ui-size-sm', md: 'ui-size-md', lg: 'ui-size-lg', icon: 'ui-size-icon' },
  }, defaultVariants: { variant: 'primary', size: 'md' },
});

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  loading?: boolean;
  leadingIcon?: React.ReactNode;
  trailingIcon?: React.ReactNode;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(function Button({ asChild, loading = false, disabled = false, leadingIcon, trailingIcon, variant, size, className, children, type, onClick, onKeyDown, ...props }, ref) {
  const blocked = disabled || loading;
  const styles = cn(buttonVariants({ variant, size }), blocked && 'opacity-50 cursor-not-allowed', className);
  if (asChild) {
    // A disabled Slot must not forward the child's handlers or navigable href.
    const child = React.Children.only(children) as React.ReactElement<Record<string, unknown>>;
    if (blocked) {
      const inert = React.cloneElement(child, {
        href: undefined, tabIndex: -1, 'aria-disabled': true,
        ...(child.type === 'button' ? { disabled: true, type: 'button' } : {}),
        onClick: (event: React.MouseEvent) => { event.preventDefault(); event.stopPropagation(); },
        onKeyDown: (event: React.KeyboardEvent) => { event.preventDefault(); event.stopPropagation(); },
      });
      return <Slot {...props} ref={ref} className={styles} aria-busy={loading || undefined}>{inert}</Slot>;
    }
    const target = child.type === 'button' && child.props.type == null ? React.cloneElement(child, { type: type ?? 'button' }) : child;
    return <Slot {...props} ref={ref} className={styles} onClick={onClick} onKeyDown={onKeyDown}>{target}</Slot>;
  }
  return <button {...props} ref={ref} type={type ?? 'button'} className={styles} disabled={blocked} aria-busy={loading || undefined} onClick={onClick} onKeyDown={onKeyDown}>{leadingIcon}{children}{trailingIcon}</button>;
});
