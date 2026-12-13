"use client";

import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { cn } from '../../lib/utils';

/** Returns true only when outside-click closing is enabled and both press start and release occurred on the backdrop itself. */
export function shouldCloseOnBackdropClick(
  closeOnOutsideClick: boolean,
  pressedOnBackdrop: boolean,
  target: EventTarget | null,
  currentTarget: EventTarget | null
): boolean {
  return closeOnOutsideClick && pressedOnBackdrop && target !== null && target === currentTarget;
}

/** Tracks pointer/mouse press origin so dragging text out onto the modal backdrop never triggers onClose. */
export function useBackdropPressGuard(onClose: () => void, closeOnOutsideClick = true) {
  const pressedOnBackdropRef = useRef(false);

  const resetPress = () => {
    pressedOnBackdropRef.current = false;
  };

  const backdropHandlers = {
    onMouseDown: (e: React.MouseEvent<HTMLElement>) => {
      pressedOnBackdropRef.current = e.target === e.currentTarget;
    },
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      pressedOnBackdropRef.current = e.target === e.currentTarget;
    },
    onClick: (e: React.MouseEvent<HTMLElement>) => {
      const startedOnBackdrop = pressedOnBackdropRef.current;
      pressedOnBackdropRef.current = false;
      if (shouldCloseOnBackdropClick(closeOnOutsideClick, startedOnBackdrop, e.target, e.currentTarget)) {
        onClose();
      }
    },
  };

  return { backdropHandlers, resetPress };
}

export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string | React.ReactNode;
  description?: string | React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '3xl' | '4xl' | '5xl' | 'full';
  className?: string;
  closeOnOutsideClick?: boolean;
  hideCloseButton?: boolean;
}

const sizeClasses = {
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-lg',
  xl: 'max-w-2xl',
  '2xl': 'max-w-4xl',
  '3xl': 'max-w-5xl',
  '4xl': 'max-w-6xl',
  '5xl': 'max-w-7xl',
  full: 'max-w-[95vw]',
};

export function Modal({
  isOpen,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
  className,
  closeOnOutsideClick = true,
  hideCloseButton = false,
}: ModalProps) {
  const modalRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  const hasFocusedRef = useRef(false);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const titleId = React.useId();
  const { backdropHandlers, resetPress } = useBackdropPressGuard(() => onCloseRef.current(), closeOnOutsideClick);

  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    if (!isOpen) {
      resetPress();
      hasFocusedRef.current = false;
      if (returnFocusRef.current && typeof returnFocusRef.current.focus === 'function') {
        returnFocusRef.current.focus();
        returnFocusRef.current = null;
      }
      return;
    }

    if (!returnFocusRef.current && document.activeElement instanceof HTMLElement) {
      returnFocusRef.current = document.activeElement;
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCloseRef.current();
      }
      if (e.key === 'Tab' && modalRef.current) {
        const focusableElements = modalRef.current.querySelectorAll<HTMLElement>(
          'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'
        );
        if (focusableElements.length === 0) return;

        const firstElement = focusableElements[0];
        const lastElement = focusableElements[focusableElements.length - 1];

        if (e.shiftKey) {
          if (document.activeElement === firstElement || !modalRef.current.contains(document.activeElement)) {
            lastElement?.focus();
            e.preventDefault();
          }
        } else {
          if (document.activeElement === lastElement || !modalRef.current.contains(document.activeElement)) {
            firstElement?.focus();
            e.preventDefault();
          }
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);

    if (!hasFocusedRef.current) {
      hasFocusedRef.current = true;
      if (!modalRef.current?.contains(document.activeElement)) {
        const autoFocusEl = modalRef.current?.querySelector<HTMLElement>(
          '[autofocus], input:not([type="hidden"]):not(:disabled), select:not(:disabled), textarea:not(:disabled)'
        );
        if (autoFocusEl) {
          autoFocusEl.focus();
        } else {
          const focusable = modalRef.current?.querySelectorAll<HTMLElement>(
            'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'
          );
          if (focusable && focusable.length > 0) {
            focusable[0].focus();
          } else {
            modalRef.current?.focus();
          }
        }
      }
    }

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-admin-bg-dark/50 animate-fade-in"
      {...backdropHandlers}
    >
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        tabIndex={-1}
        className={cn(
          'bg-admin-bg-surface border border-admin-border sm:rounded-lg rounded-t-[16px] shadow-modal w-full overflow-hidden flex flex-col max-h-[90vh] animate-scale-in relative focus:outline-none',
          sizeClasses[size],
          className
        )}
      >
        {(title || description) && (
          <div className="px-5 py-4 border-b border-admin-border-subtle flex items-start justify-between gap-4 bg-admin-bg-surface">
            <div className="min-w-0">
              {typeof title === 'string' ? (
                <h3 id={titleId} className="text-lg font-bold text-admin-text-primary tracking-tight">
                  {title}
                </h3>
              ) : (
                <div id={titleId}>{title}</div>
              )}
              {description && (
                <p className="text-xs text-admin-text-secondary mt-1">{description}</p>
              )}
            </div>
            {!hideCloseButton && (
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] -mr-2 -mt-1 inline-flex items-center justify-center text-admin-text-muted hover:text-admin-text-primary rounded-md hover:bg-admin-bg-subtle transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-admin-accent"
                aria-label="Close modal"
              >
                <X size={18} aria-hidden="true" />
              </button>
            )}
          </div>
        )}

        <div className="p-5 overflow-y-auto flex-1 custom-scrollbar">
          {children}
        </div>

        {footer && (
          <div className="px-5 py-3.5 border-t border-admin-border-subtle bg-admin-bg-subtle flex items-center justify-end gap-2">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
