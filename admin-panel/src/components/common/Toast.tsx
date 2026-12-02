import React, { useEffect, useRef, useState } from 'react';
import { X, CheckCircle, AlertCircle, Info, ArrowRight } from 'lucide-react';
import { cn } from '../../lib/utils';

export type ToastType = 'success' | 'error' | 'info';

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastProps {
  id: string;
  title?: string;
  message: string;
  type: ToastType;
  action?: ToastAction;
  onDismiss: (id: string) => void;
}

const variants: Record<ToastType, string> = {
  success: 'bg-admin-completed-bg border-admin-success-border border-l-4 border-l-admin-completed-fg text-admin-completed-fg',
  error:   'bg-admin-urgent-bg border-admin-danger-border border-l-4 border-l-admin-urgent-fg text-admin-urgent-fg',
  info:    'bg-admin-progress-bg border-admin-info-border border-l-4 border-l-admin-progress-fg text-admin-progress-fg',
};

const icons: Record<ToastType, React.ReactNode> = {
  success: <CheckCircle size={18} className="shrink-0 mt-0.5" aria-hidden="true" />,
  error:   <AlertCircle size={18} className="shrink-0 mt-0.5" aria-hidden="true" />,
  info:    <Info size={18} className="shrink-0 mt-0.5" aria-hidden="true" />,
};

export function Toast({ id, title, message, type = 'info', action, onDismiss }: ToastProps) {
  const duration = action ? 6000 : 4500;
  const [paused, setPaused] = useState(false);
  const remainingRef = useRef(duration);
  const startRef = useRef<number>(Date.now());

  useEffect(() => {
    if (paused) return;
    startRef.current = Date.now();
    const timer = setTimeout(() => {
      onDismiss(id);
    }, remainingRef.current);

    return () => {
      clearTimeout(timer);
      const elapsed = Date.now() - startRef.current;
      remainingRef.current = Math.max(0, remainingRef.current - elapsed);
    };
  }, [id, paused, onDismiss]);

  return (
    <div
      role={type === 'error' ? 'alert' : 'status'}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className={cn(
        'flex items-start justify-between gap-3 p-3.5 rounded-lg border shadow-modal animate-scale-in max-w-sm sm:max-w-md w-full pointer-events-auto',
        variants[type]
      )}
    >
      <div className="flex items-start gap-2.5 min-w-0 flex-1">
        {icons[type]}
        <div className="flex-1 min-w-0">
          {title && (
            <p className="text-sm font-semibold leading-tight line-clamp-1">
              {title}
            </p>
          )}
          <p
            className={cn(
              'text-sm leading-snug break-words',
              title ? 'text-xs mt-1 font-normal line-clamp-2' : 'font-medium'
            )}
          >
            {message}
          </p>

          {action && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                action.onClick();
                onDismiss(id);
              }}
              className="mt-2 inline-flex items-center gap-1 text-xs font-semibold underline underline-offset-2 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-admin-accent rounded"
            >
              <span>{action.label}</span>
              <ArrowRight size={13} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
      <button
        type="button"
        onClick={() => onDismiss(id)}
        className="min-h-[44px] min-w-[44px] -mr-2 -mt-2 inline-flex items-center justify-center rounded-md hover:bg-black/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-admin-accent shrink-0 cursor-pointer"
        aria-label="Dismiss notification"
      >
        <X size={16} aria-hidden="true" />
      </button>
    </div>
  );
}
