import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva } from 'class-variance-authority';
import { cn } from '../cn.js';
export const buttonVariants = cva('inline-flex items-center justify-center gap-2 rounded-control font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50 disabled:cursor-not-allowed', {
    variants: {
        variant: {
            primary: 'bg-accent text-surface', secondary: 'bg-accent-soft text-ink',
            outline: 'border border-border bg-surface text-ink', ghost: 'bg-transparent text-ink',
            destructive: 'bg-danger text-surface', link: 'bg-transparent text-accent underline',
        },
        size: { sm: 'h-8 px-3 text-xs', md: 'h-9 px-4 text-sm', lg: 'h-10 px-5 text-sm', icon: 'size-9 p-0' },
    }, defaultVariants: { variant: 'primary', size: 'md' },
});
export const Button = React.forwardRef(function Button({ asChild, loading = false, disabled = false, leadingIcon, trailingIcon, variant, size, className, children, type, onClick, onKeyDown, ...props }, ref) {
    const blocked = disabled || loading;
    const styles = cn(buttonVariants({ variant, size }), blocked && 'opacity-50 cursor-not-allowed', className);
    if (asChild) {
        // A disabled Slot must not forward the child's handlers or navigable href.
        const child = React.Children.only(children);
        if (blocked) {
            const inert = React.cloneElement(child, {
                href: undefined, tabIndex: -1, 'aria-disabled': true,
                ...(child.type === 'button' ? { disabled: true, type: 'button' } : {}),
                onClick: (event) => { event.preventDefault(); event.stopPropagation(); },
                onKeyDown: (event) => { event.preventDefault(); event.stopPropagation(); },
            });
            return _jsx(Slot, { ...props, ref: ref, className: styles, "aria-busy": loading || undefined, children: inert });
        }
        const target = child.type === 'button' && child.props.type == null ? React.cloneElement(child, { type: type ?? 'button' }) : child;
        return _jsx(Slot, { ...props, ref: ref, className: styles, onClick: onClick, onKeyDown: onKeyDown, children: target });
    }
    return _jsxs("button", { ...props, ref: ref, type: type ?? 'button', className: styles, disabled: blocked, "aria-busy": loading || undefined, onClick: onClick, onKeyDown: onKeyDown, children: [leadingIcon, children, trailingIcon] });
});
//# sourceMappingURL=button.js.map