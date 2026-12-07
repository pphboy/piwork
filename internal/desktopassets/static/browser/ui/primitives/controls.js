import { jsx as _jsx } from "react/jsx-runtime";
import * as React from 'react';
import { cn } from '../cn.js';
// Shared with the native reconciler, which retains ownership of active inputs.
export const fieldClass = 'rounded-control border border-border bg-surface px-3 py-2 text-sm text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50';
export const Input = React.forwardRef(function Input({ className, ...props }, ref) { return _jsx("input", { ref: ref, className: cn(fieldClass, className), ...props }); });
export const Textarea = React.forwardRef(function Textarea({ className, ...props }, ref) { return _jsx("textarea", { ref: ref, className: cn(fieldClass, className), ...props }); });
export const Select = React.forwardRef(function Select({ className, ...props }, ref) { return _jsx("select", { ref: ref, className: cn(fieldClass, className), ...props }); });
export const checkboxClass = 'size-4 accent-accent';
export const Checkbox = React.forwardRef(function Checkbox({ className, ...props }, ref) { return _jsx("input", { ref: ref, type: "checkbox", className: cn(checkboxClass, className), ...props }); });
export const Switch = React.forwardRef(function Switch({ className, ...props }, ref) { return _jsx("input", { ref: ref, type: "checkbox", role: "switch", className: cn('h-5 w-9 cursor-pointer appearance-none rounded-full bg-border before:block before:size-4 before:translate-x-0.5 before:translate-y-0.5 before:rounded-full before:bg-surface checked:bg-accent checked:before:translate-x-[18px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50', className), ...props }); });
export function Badge({ className, ...props }) { return _jsx("span", { className: cn('inline-flex items-center rounded-full bg-accent-soft px-2 py-0.5 text-xs text-ink', className), ...props }); }
export function Separator({ className, decorative = true, orientation = 'horizontal', ...props }) { return _jsx("div", { role: decorative ? 'none' : 'separator', "aria-orientation": decorative ? undefined : orientation, className: cn('shrink-0 bg-border', orientation === 'horizontal' ? 'h-px w-full' : 'h-full w-px', className), ...props }); }
export function Avatar({ src, alt, fallback, className }) {
    const [failedSrc, setFailedSrc] = React.useState();
    return _jsx("span", { className: cn('inline-flex size-8 items-center justify-center overflow-hidden rounded-full bg-accent-soft text-ink', className), children: src && failedSrc !== src ? _jsx("img", { src: src, alt: alt, className: "size-full object-cover", onError: () => setFailedSrc(src) }) : _jsx("span", { role: "img", "aria-label": alt, children: fallback }) });
}
//# sourceMappingURL=controls.js.map