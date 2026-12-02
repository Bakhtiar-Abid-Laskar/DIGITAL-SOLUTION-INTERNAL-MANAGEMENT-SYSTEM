"use client";

import React from "react";
import { Printer, CheckCircle2 } from "lucide-react";
import { Modal } from "./Modal";
import { cn } from "../../lib/utils";

export interface PrintProgressState {
  isOpen: boolean;
  percent: number;
  message: string;
  isComplete?: boolean;
}

interface PrintProgressModalProps {
  state: PrintProgressState | null;
  onClose?: () => void;
}

export function PrintProgressModal({ state, onClose }: PrintProgressModalProps) {
  if (!state || !state.isOpen) return null;

  const percent = Math.min(100, Math.max(0, state.percent));
  const isComplete = percent >= 100 || state.isComplete;

  return (
    <Modal
      isOpen={state.isOpen}
      onClose={onClose || (() => {})}
      size="sm"
      closeOnOutsideClick={Boolean(isComplete && onClose)}
      hideCloseButton={!onClose}
      title={
        <div className="flex items-center gap-3">
          <div
            className={cn(
              "w-9 h-9 rounded-md flex items-center justify-center shrink-0 border",
              isComplete
                ? "bg-admin-completed-bg border-admin-success-border text-admin-completed-fg"
                : "bg-admin-accent-dim border-admin-accent/20 text-admin-accent"
            )}
          >
            {isComplete ? (
              <CheckCircle2 size={18} aria-hidden="true" />
            ) : (
              <Printer size={18} aria-hidden="true" />
            )}
          </div>
          <div className="min-w-0">
            <h3 className="text-base font-bold text-admin-text-primary tracking-tight">
              {isComplete ? "Document ready" : "Generating document"}
            </h3>
            <p className="text-xs text-admin-text-secondary mt-0.5 truncate">
              {isComplete ? "Opening print preview." : "Preparing printable PDF layout."}
            </p>
          </div>
        </div>
      }
    >
      <div className="space-y-2.5" role="status" aria-live="polite">
        <div className="flex justify-between items-center text-xs">
          <span className="font-medium text-admin-text-secondary truncate mr-2">
            {state.message || "Processing document..."}
          </span>
          <span className="font-bold text-admin-text-primary tabular-nums shrink-0">
            {percent}%
          </span>
        </div>

        <div
          className="h-2 rounded-full bg-admin-bg-subtle border border-admin-border-subtle overflow-hidden"
          role="progressbar"
          aria-valuenow={percent}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div
            className={cn(
              "h-full rounded-full transition-all duration-200 ease-[cubic-bezier(0.2,0,0,1)]",
              isComplete ? "bg-admin-success" : "bg-admin-accent"
            )}
            style={{ width: `${percent}%` }}
          />
        </div>
      </div>
    </Modal>
  );
}
