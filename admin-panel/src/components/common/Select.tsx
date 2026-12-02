import React from 'react';
import { AlertCircle, ChevronDown } from 'lucide-react';
import { cn } from '../../lib/utils';

interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  error?: boolean | string;
  label?: string;
  helperText?: string;
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ className, error, label, helperText, id, required, children, ...props }, ref) => {
    const generatedId = React.useId();
    const selectId = id || (label ? `select-${generatedId}` : undefined);
    const hasError = Boolean(error);
    const errorMessage = typeof error === 'string' ? error : undefined;
    const describedById = errorMessage || helperText ? `${selectId || generatedId}-desc` : undefined;

    const selectControl = (
      <div className="relative w-full">
        <select
          ref={ref}
          id={selectId}
          required={required}
          aria-invalid={hasError || undefined}
          aria-describedby={describedById}
          aria-label={label ? undefined : props['aria-label'] || props.name || 'Select field'}
          className={cn(
            "flex h-11 sm:h-10 w-full appearance-none rounded-md border bg-admin-bg-surface px-3 py-2 pr-10 text-sm text-admin-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-admin-accent focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50 transition-colors duration-150",
            hasError
              ? "border-admin-danger focus-visible:ring-admin-danger"
              : "border-admin-border-control focus-visible:border-admin-accent",
            className
          )}
          {...props}
        >
          {children}
        </select>
        <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3">
          <ChevronDown className="h-4 w-4 text-admin-text-muted" aria-hidden="true" />
        </div>
      </div>
    );

    if (!label && !errorMessage && !helperText) {
      return selectControl;
    }

    return (
      <div className="space-y-1.5 w-full">
        {label && (
          <label
            htmlFor={selectId}
            className="block text-xs font-semibold text-admin-text-secondary tracking-wide"
          >
            {label}
            {required && <span className="text-admin-danger ml-0.5" aria-hidden="true">*</span>}
          </label>
        )}
        {selectControl}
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
Select.displayName = "Select";
