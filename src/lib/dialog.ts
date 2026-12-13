import { useEffect, type RefObject } from 'react';

/**
 * Modern Web Guidance compliant native <dialog> helper:
 * - Opens via showModal() (top-layer, native Esc, native inert background, automatic focus restore)
 * - Resets dialog.returnValue = '' on close
 * - Provides Safari backdrop light-dismiss fallback (pointerdown + pointerup outside bounding rect)
 *   when `'closedBy' in HTMLDialogElement.prototype` is false.
 * - Supports reduced-motion & cross-browser exit animation via `data-closing` fallback.
 */
export function useModalDialog(
  dialogRef: RefObject<HTMLDialogElement | null>,
  open: boolean,
  onClose: () => void,
  options: { lightDismiss?: boolean; preventClose?: boolean } = {}
): void {
  const { lightDismiss = true, preventClose = false } = options;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (!dialog.open) {
        dialog.removeAttribute('data-closing');
        dialog.showModal();
      }
    } else if (dialog.open) {
      const supportsDiscreteExit =
        typeof CSS !== 'undefined' &&
        typeof CSS.supports === 'function' &&
        CSS.supports('overlay', 'auto');

      if (supportsDiscreteExit || dialog.getAnimations().length === 0) {
        dialog.close();
      } else {
        dialog.setAttribute('data-closing', 'true');
        const anims = dialog.getAnimations({ subtree: true });
        if (anims.length === 0) {
          dialog.removeAttribute('data-closing');
          dialog.close();
        } else {
          void Promise.race([
            Promise.allSettled(anims.map((a) => a.finished)),
            new Promise((resolve) => window.setTimeout(resolve, 260)),
          ]).then(() => {
            dialog.removeAttribute('data-closing');
            if (dialog.open) dialog.close();
          });
        }
      }
    }
  }, [dialogRef, open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = '';
      onClose();
    };

    const handleCancel = (e: Event) => {
      if (preventClose) {
        e.preventDefault();
      }
    };

    dialog.addEventListener('close', handleClose);
    dialog.addEventListener('cancel', handleCancel);

    // Safari fallback for closedby="any"
    const supportsClosedBy =
      typeof HTMLDialogElement !== 'undefined' && 'closedBy' in HTMLDialogElement.prototype;

    if (lightDismiss && !preventClose && !supportsClosedBy) {
      let pressedOutside = false;
      const isOutside = (e: PointerEvent) => {
        const rect = dialog.getBoundingClientRect();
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
        if (pressedOutside && isOutside(e) && dialog.open) {
          dialog.close();
        }
        pressedOutside = false;
      };

      dialog.addEventListener('pointerdown', onPointerDown);
      dialog.addEventListener('pointerup', onPointerUp);

      return () => {
        dialog.removeEventListener('close', handleClose);
        dialog.removeEventListener('cancel', handleCancel);
        dialog.removeEventListener('pointerdown', onPointerDown);
        dialog.removeEventListener('pointerup', onPointerUp);
      };
    }

    return () => {
      dialog.removeEventListener('close', handleClose);
      dialog.removeEventListener('cancel', handleCancel);
    };
  }, [dialogRef, onClose, lightDismiss, preventClose]);
}

export function getClosedByProps(mode: 'any' | 'closerequest' | 'none'): Record<string, unknown> {
  return { closedby: mode };
}
