import type { ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Dialog } from './Dialog';
import { Button } from './Button';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  onClose: () => void;
  loading?: boolean;
  error?: string | null;
}

export function ConfirmDialog({ open, title, message, confirmLabel, onConfirm, onClose, loading, error }: ConfirmDialogProps) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={loading}>
            Cancel
          </Button>
          <Button variant="danger" onClick={onConfirm} loading={loading}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="flex gap-3 text-sm text-ink-2">
        <AlertTriangle className="mt-0.5 size-4 shrink-0 text-crit" aria-hidden />
        <div className="space-y-3">
          <div>{message}</div>
          {error && (
            <p role="alert" className="rounded-lg border border-crit/40 bg-crit/10 px-3 py-2 text-crit-ink">
              {error}
            </p>
          )}
        </div>
      </div>
    </Dialog>
  );
}
