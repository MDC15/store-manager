'use client';

import * as React from 'react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export function ConfirmActionDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = 'Xác nhận',
  cancelLabel = 'Hủy',
  destructive = false,
  requireText = false,
  textLabel = 'Lý do',
  textPlaceholder = '',
  textRequiredMessage = 'Vui lòng nhập nội dung',
  children,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  requireText?: boolean;
  textLabel?: string;
  textPlaceholder?: string;
  textRequiredMessage?: string;
  children?: React.ReactNode;
  onConfirm: (text: string) => Promise<void> | void;
}) {
  const [text, setText] = React.useState('');
  const [error, setError] = React.useState('');
  const [pending, setPending] = React.useState(false);

  React.useEffect(() => {
    if (open) {
      setText('');
      setError('');
      setPending(false);
    }
  }, [open]);

  const handleConfirm = async (e: React.MouseEvent) => {
    e.preventDefault();
    if (requireText && !text.trim()) {
      setError(textRequiredMessage);
      return;
    }
    setPending(true);
    try {
      await onConfirm(text.trim());
      onOpenChange(false);
    } catch {
      // Errors are surfaced by the caller via toast; keep dialog open
    } finally {
      setPending(false);
    }
  };

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          {description ? (
            <AlertDialogDescription>{description}</AlertDialogDescription>
          ) : null}
        </AlertDialogHeader>
        {children ? <div className="space-y-3">{children}</div> : null}
        {requireText ? (
          <div className="space-y-2">
            <Label htmlFor="confirm-action-text">{textLabel}</Label>
            <Input
              id="confirm-action-text"
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                if (error) setError('');
              }}
              placeholder={textPlaceholder}
              aria-invalid={!!error}
              autoComplete="off"
            />
            {error ? <p className="text-xs font-medium text-destructive">{error}</p> : null}
          </div>
        ) : null}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>{cancelLabel}</AlertDialogCancel>
          <AlertDialogAction
            onClick={handleConfirm}
            disabled={pending}
            className={cn(
              destructive &&
                buttonVariants({ variant: 'destructive' })
            )}
          >
            {pending ? 'Đang xử lý...' : confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
