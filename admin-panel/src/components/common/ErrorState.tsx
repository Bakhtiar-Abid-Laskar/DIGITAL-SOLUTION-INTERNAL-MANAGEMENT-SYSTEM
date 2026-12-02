import React from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';
import { Button } from './Button';
import { Card, CardContent } from './Card';

interface ErrorStateProps {
  title?: string;
  message?: string;
  onRetry?: () => void;
  asCard?: boolean;
}

export function ErrorState({
  title = 'Unable to load data',
  message = 'There was an error loading this information. Try again.',
  onRetry,
  asCard = true,
}: ErrorStateProps) {
  const content = (
    <div className="flex flex-col items-center justify-center p-8 text-center h-full" role="alert">
      <div className="w-11 h-11 rounded-lg bg-admin-urgent-bg border border-admin-danger-border flex items-center justify-center mb-3">
        <AlertCircle size={22} className="text-admin-danger" aria-hidden="true" />
      </div>
      <h3 className="text-base font-semibold text-admin-text-primary mb-1">{title}</h3>
      <p className="text-sm text-admin-text-secondary mb-5 max-w-md">{message}</p>
      {onRetry && (
        <Button
          variant="outline"
          size="md"
          onClick={onRetry}
          leftIcon={<RefreshCw size={15} />}
        >
          Try again
        </Button>
      )}
    </div>
  );

  if (asCard) {
    return (
      <Card stateAccent="danger">
        <CardContent className="p-0">{content}</CardContent>
      </Card>
    );
  }

  return content;
}
