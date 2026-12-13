import { useEffect, useId, useRef, type ReactNode } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { useAdminModuleActive } from './AdminContext';

export interface AdminDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl' | 'full';
  lightDismiss?: boolean;
  footer?: ReactNode;
  children: ReactNode;
}

const SIZE_CLASSES: Record<NonNullable<AdminDialogProps['size']>, string> = {
  sm: 'w-[min(28rem,calc(100vw-2rem))] max-w-none',
  md: 'w-[min(42rem,calc(100vw-2rem))] max-w-none',
  lg: 'w-[min(56rem,calc(100vw-2rem))] max-w-none',
  xl: 'w-[min(72rem,calc(100vw-2rem))] max-w-none',
  full: 'w-[min(84rem,calc(100vw-2rem))] max-w-none',
};

/**
 * Native modal <dialog> following Modern Web Guidance:
 * - Uses showModal() for top-layer promotion, inert backdrop, Esc & focus restoration.
 * - Provides closedby="any" with Safari pointerdown/pointerup fallback.
 * - Resets returnValue on close and uses aria-labelledby referencing its <h1>.
 */
export function AdminDialog({
  open,
  onClose,
  title,
  description,
  size = 'md',
  lightDismiss = true,
  footer,
  children,
}: AdminDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const onCloseRef = useRef(onClose);
  const closingProgrammaticallyRef = useRef(false);
  const isModuleActive = useAdminModuleActive();
  const titleId = useId();
  const descId = useId();

  onCloseRef.current = onClose;

  // Pause the native top-layer <dialog> while its keep-alive parent module is hidden
  // without invoking onClose(), so open modal drafts restore intact when returning.
  const shouldBeOpen = open && isModuleActive;

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;

    if (shouldBeOpen && !dlg.open) {
      closingProgrammaticallyRef.current = false;
      dlg.showModal();
    } else if (!shouldBeOpen && dlg.open) {
      closingProgrammaticallyRef.current = true;
      dlg.close();
    }
  }, [shouldBeOpen]);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;

    const handleClose = () => {
      dlg.returnValue = '';
      if (closingProgrammaticallyRef.current) {
        closingProgrammaticallyRef.current = false;
        return;
      }
      onCloseRef.current();
    };

    const handleCancel = (event: Event) => {
      if (!lightDismiss) {
        event.preventDefault();
      }
    };

    dlg.addEventListener('close', handleClose);
    dlg.addEventListener('cancel', handleCancel);

    // Mandatory Safari fallback for closedby="any"
    let cleanupPointerFallback: (() => void) | undefined;
    if (
      lightDismiss &&
      typeof HTMLDialogElement !== 'undefined' &&
      !('closedBy' in HTMLDialogElement.prototype)
    ) {
      let pressedOutside = false;
      const isOutside = (e: PointerEvent): boolean => {
        const rect = dlg.getBoundingClientRect();
        return (
          e.clientX < rect.left ||
          e.clientX > rect.right ||
          e.clientY < rect.top ||
          e.clientY > rect.bottom
        );
      };
      const onPointerDown = (e: PointerEvent) => {
        pressedOutside = isOutside(e);
      };
      const onPointerUp = (e: PointerEvent) => {
        if (pressedOutside && isOutside(e) && dlg.open) {
          dlg.close();
        }
        pressedOutside = false;
      };
      dlg.addEventListener('pointerdown', onPointerDown);
      dlg.addEventListener('pointerup', onPointerUp);
      cleanupPointerFallback = () => {
        dlg.removeEventListener('pointerdown', onPointerDown);
        dlg.removeEventListener('pointerup', onPointerUp);
      };
    }

    return () => {
      dlg.removeEventListener('close', handleClose);
      dlg.removeEventListener('cancel', handleCancel);
      cleanupPointerFallback?.();
    };
  }, [lightDismiss]);

  const extraAttrs = {
    closedby: lightDismiss ? 'any' : 'none',
  } as Record<string, unknown>;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={description ? descId : undefined}
      className={`no-print p-0 overflow-hidden bg-white text-slate-900 rounded-2xl border border-slate-200 shadow-2xl ${SIZE_CLASSES[size]} open:flex open:flex-col`}
      style={{ maxInlineSize: 'calc(100vw - 2rem)' }}
      {...extraAttrs}
    >
      <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-slate-200 bg-slate-50/90 shrink-0">
        <div className="min-w-0">
          <h2
            id={titleId}
            className="text-lg font-semibold text-slate-900 leading-snug tracking-tight"
          >
            {title}
          </h2>
          {description && (
            <p id={descId} className="text-sm text-slate-600 mt-0.5">
              {description}
            </p>
          )}
        </div>
        <button
          type="button"
          disabled={!lightDismiss}
          onClick={() => {
            if (!lightDismiss) return;
            dialogRef.current?.close();
          }}
          aria-label="Close dialog"
          className="inline-flex items-center justify-center w-11 h-11 -mr-2 -mt-1 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 transition-colors shrink-0 disabled:opacity-40 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
        >
          <X className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>

      <div className="px-6 py-5 overflow-y-auto flex-1 overscroll-contain">{children}</div>

      {footer && (
        <div className="flex flex-wrap items-center justify-end gap-3 px-6 py-4 border-t border-slate-200 bg-slate-50/90 shrink-0">
          {footer}
        </div>
      )}
    </dialog>
  );
}

export interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  variant?: 'danger' | 'warning' | 'primary';
  busy?: boolean;
  children?: ReactNode;
  confirmDisabled?: boolean;
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel,
  cancelLabel = 'Cancel',
  variant = 'danger',
  busy = false,
  children,
  confirmDisabled = false,
}: ConfirmDialogProps) {
  const confirmButtonClass =
    variant === 'danger'
      ? 'bg-red-700 hover:bg-red-800 text-white focus-visible:ring-red-700'
      : variant === 'warning'
        ? 'bg-[#B45309] hover:bg-[#92400E] text-white focus-visible:ring-[#B45309]'
        : 'bg-[#0C6460] hover:bg-[#094F4C] text-white focus-visible:ring-[#0C6460]';

  return (
    <AdminDialog
      open={open}
      onClose={onClose}
      title={title}
      size="sm"
      lightDismiss={!busy}
      footer={
        <>
          <button
            type="button"
            autoFocus
            disabled={busy}
            onClick={onClose}
            className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy || confirmDisabled}
            onClick={() => void onConfirm()}
            className={`min-h-[44px] px-4 py-2 text-sm font-semibold rounded-lg transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${confirmButtonClass}`}
          >
            {busy ? 'Processing…' : confirmLabel}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex items-start gap-3">
          <span
            className={`inline-flex items-center justify-center w-10 h-10 rounded-full shrink-0 ${
              variant === 'danger'
                ? 'bg-red-50 text-red-700'
                : variant === 'warning'
                  ? 'bg-amber-50 text-[#B45309]'
                  : 'bg-[#EFFDFC] text-[#0C6460]'
            }`}
          >
            <AlertTriangle className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />
          </span>
          <p className="text-sm text-slate-700 leading-relaxed pt-1">{message}</p>
        </div>
        {children}
      </div>
    </AdminDialog>
  );
}
