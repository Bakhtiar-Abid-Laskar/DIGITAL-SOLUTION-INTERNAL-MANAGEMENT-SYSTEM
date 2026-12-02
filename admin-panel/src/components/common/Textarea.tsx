import React from 'react';
import { AlertCircle } from 'lucide-react';
import { cn } from '../../lib/utils';

interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  error?: boolean | string;
  label?: string;
  helperText?: string;
}

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, error, label, helperText, id, required, ...props }, ref) => {
    const generatedId = React.useId();
    const textareaId = id || (label ? `textarea-${generatedId}` : undefined);
    const hasError = Boolean(error);
    const errorMessage = typeof error === 'string' ? error : undefined;
    const describedById = errorMessage || helperText ? `${textareaId || generatedId}-desc` : undefined;

    const textareaEl = (
      <textarea
        ref={ref}
        id={textareaId}
        required={required}
        aria-invalid={hasError || undefined}
        aria-describedby={describedById}
        className={cn(
          "flex min-h-[80px] w-full rounded-md border bg-admin-bg-surface px-3 py-2 text-sm text-admin-text-primary placeholder:text-admin-text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-admin-accent focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50 transition-colors duration-150",
          hasError
            ? "border-admin-danger focus-visible:ring-admin-danger"
            : "border-admin-border-control focus-visible:border-admin-accent",
          className
        )}
        {...props}
      />
    );

    if (!label && !errorMessage && !helperText) {
      return textareaEl;
    }

    return (
      <div className="space-y-1.5 w-full">
        {label && (
          <label
            htmlFor={textareaId}
            className="block text-xs font-semibold text-admin-text-secondary tracking-wide"
          >
            {label}
            {required && <span className="text-admin-danger ml-0.5" aria-hidden="true">*</span>}
          </label>
        )}
        {textareaEl}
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
Textarea.displayName = "Textarea";
