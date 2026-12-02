import React from 'react';
import { AlertCircle } from 'lucide-react';
import { cn } from '../../lib/utils';

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  error?: boolean | string;
  label?: string;
  helperText?: string;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, error, label, helperText, id, required, ...props }, ref) => {
    const generatedId = React.useId();
    const inputId = id || (label ? `input-${generatedId}` : undefined);
    const hasError = Boolean(error);
    const errorMessage = typeof error === 'string' ? error : undefined;
    const describedById = errorMessage || helperText ? `${inputId || generatedId}-desc` : undefined;

    const inputEl = (
      <input
        ref={ref}
        id={inputId}
        required={required}
        aria-invalid={hasError || undefined}
        aria-describedby={describedById}
        aria-label={label ? undefined : props['aria-label'] || props.placeholder || props.name || 'Input field'}
        className={cn(
          "flex h-11 sm:h-10 w-full rounded-md border bg-admin-bg-surface px-3 py-2 text-sm text-admin-text-primary file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-admin-text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-admin-accent focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50 transition-colors duration-150",
          hasError
            ? "border-admin-danger focus-visible:ring-admin-danger"
            : "border-admin-border-control focus-visible:border-admin-accent",
          className
        )}
        {...props}
      />
    );

    if (!label && !errorMessage && !helperText) {
      return inputEl;
    }

    return (
      <div className="space-y-1.5 w-full">
        {label && (
          <label
            htmlFor={inputId}
            className="block text-xs font-semibold text-admin-text-secondary tracking-wide"
          >
            {label}
            {required && <span className="text-admin-danger ml-0.5" aria-hidden="true">*</span>}
          </label>
        )}
        {inputEl}
        {errorMessage ? (
          <p id={describedById} className="flex items-center gap-1 text-xs text-admin-danger font-medium" role="alert">
            <AlertCircle size={12} className="shrink-0" aria-hidden="true" />
            <span>{errorMessage}</span>
          </p>
        ) : helperText ? (
          <p id={describedById} className="text-xs text-admin-text-muted">
            {helperText}
          </p>
        ) : null}
      </div>
    );
  }
);
Input.displayName = "Input";
