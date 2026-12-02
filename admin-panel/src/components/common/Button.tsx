import React from 'react';
import { cn } from '../../lib/utils';
import { Loader2 } from 'lucide-react';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg' | 'icon';
  isLoading?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
}

const variants = {
  primary: "bg-admin-accent text-white hover:bg-admin-accent-dark active:bg-admin-accent-dark border border-transparent",
  secondary: "bg-admin-bg-subtle text-admin-text-primary hover:bg-admin-bg-hover active:bg-admin-bg-hover border border-admin-border-control",
  outline: "border border-admin-border-control bg-admin-bg-surface hover:bg-admin-bg-subtle active:bg-admin-bg-hover text-admin-text-primary",
  ghost: "bg-transparent hover:bg-admin-bg-subtle active:bg-admin-bg-hover text-admin-text-secondary hover:text-admin-text-primary",
  danger: "bg-admin-urgent-bg text-admin-urgent-fg hover:bg-admin-danger-border/60 active:bg-admin-danger-border/80 border border-admin-danger-border"
};

const sizes = {
  sm: "min-h-[44px] sm:min-h-[32px] sm:h-8 px-3 text-xs font-medium rounded-md gap-1.5",
  md: "min-h-[44px] sm:min-h-[40px] sm:h-10 px-4 text-sm font-medium rounded-md gap-2",
  lg: "min-h-[44px] h-11 px-5 text-sm font-semibold rounded-md gap-2",
  icon: "min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] sm:h-9 sm:w-9 justify-center p-0 rounded-md"
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'primary', size = 'md', isLoading, leftIcon, rightIcon, children, disabled, ...props }, ref) => {
    return (
      <button
        ref={ref}
        disabled={disabled || isLoading}
        aria-busy={isLoading || undefined}
        className={cn(
          "relative inline-flex items-center justify-center font-medium transition-colors duration-150 ease-[cubic-bezier(0.2,0,0,1)] select-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-admin-accent focus-visible:ring-offset-2 disabled:opacity-50 disabled:pointer-events-none",
          variants[variant],
          sizes[size],
          className
        )}
        {...props}
      >
        {isLoading && (
          <span className="absolute inset-0 flex items-center justify-center">
            <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
          </span>
        )}
        <span className={cn("inline-flex items-center justify-center gap-inherit", isLoading && "invisible")}>
          {leftIcon && <span className="shrink-0 inline-flex items-center">{leftIcon}</span>}
          {children}
          {rightIcon && <span className="shrink-0 inline-flex items-center">{rightIcon}</span>}
        </span>
      </button>
    );
  }
);
Button.displayName = "Button";
