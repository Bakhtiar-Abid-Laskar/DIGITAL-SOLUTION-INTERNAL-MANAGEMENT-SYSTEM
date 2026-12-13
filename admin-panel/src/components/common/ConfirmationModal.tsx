import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { Button } from './Button';
import { Modal } from './Modal';

interface ConfirmationModalProps {
  title: string;
  message: string;
  onConfirm: () => void;
  onCancel: () => void;
  confirmText?: string;
  cancelText?: string;
  isDestructive?: boolean;
}

export function ConfirmationModal({
  title,
  message,
  onConfirm,
  onCancel,
  confirmText = 'Confirm',
  cancelText = 'Cancel',
  isDestructive = true,
}: ConfirmationModalProps) {
  return (
    <Modal
      isOpen={true}
      onClose={onCancel}
      size="sm"
      closeOnOutsideClick={false}
      title={
        <div className="flex items-center gap-3">
          <div
            className={
              isDestructive
                ? 'p-2 rounded-md bg-admin-urgent-bg text-admin-urgent-fg border border-admin-danger-border'
                : 'p-2 rounded-md bg-admin-accent-dim text-admin-accent-text border border-admin-accent/20'
            }
          >
            <AlertTriangle size={18} aria-hidden="true" />
          </div>
          <span className="text-base font-bold text-admin-text-primary">{title}</span>
        </div>
      }
      footer={
        <>
          <Button variant="ghost" size="md" onClick={onCancel}>
            {cancelText}
          </Button>
          <Button variant={isDestructive ? 'danger' : 'primary'} size="md" onClick={onConfirm} autoFocus>
            {confirmText}
          </Button>
        </>
      }
    >
      <p className="text-sm text-admin-text-secondary leading-relaxed">{message}</p>
    </Modal>
  );
}
