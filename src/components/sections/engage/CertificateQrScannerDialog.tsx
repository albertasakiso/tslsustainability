import { useCallback, useId, useRef, useState } from 'react';
import {
  AlertCircle,
  ImageUp,
  Keyboard,
  Loader2,
  QrCode,
  X,
} from 'lucide-react';
import { getClosedByProps, useModalDialog } from '../../../lib/dialog';
import {
  decodeQrFromImageFile,
  NativeQrScanner,
} from '../../shared/NativeQrScanner';
import { Button } from '../../ui';
import { extractCertificateCode, formatFileSize } from './engageUtils';

interface CertificateQrScannerDialogProps {
  open: boolean;
  onClose: () => void;
  onCodeDetected: (code: string) => void;
  onFallbackToManual: () => void;
}

const MAX_QR_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB

export function CertificateQrScannerDialog({
  open,
  onClose,
  onCodeDetected,
  onFallbackToManual,
}: CertificateQrScannerDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const fileInputId = useId();

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [scanningFile, setScanningFile] = useState(false);
  const [liveStatus, setLiveStatus] = useState('');

  const handleClose = useCallback(() => {
    setErrorMessage(null);
    onClose();
  }, [onClose]);

  useModalDialog(dialogRef, open, handleClose, { lightDismiss: true });

  const handleCameraScan = useCallback(
    (decodedText: string) => {
      const extracted = extractCertificateCode(decodedText);
      if (extracted.length >= 4) {
        setErrorMessage(null);
        setLiveStatus(`QR code read: ${extracted}. Checking certificate…`);
        onCodeDetected(extracted);
      } else {
        setErrorMessage(
          'A QR code was detected, but it does not contain a valid TSL certificate code. Enter the code manually instead.'
        );
      }
    },
    [onCodeDetected]
  );

  const handleCameraError = useCallback((err: string) => {
    setErrorMessage(err);
    setLiveStatus('Camera unavailable. Image upload and manual entry are available.');
  }, []);

  async function handleFileScan(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setErrorMessage('Select an image file (PNG, JPG, or WebP) showing the certificate QR code.');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    if (file.size > MAX_QR_IMAGE_BYTES) {
      setErrorMessage(
        `The selected image (${formatFileSize(file.size)}) exceeds the 10\u00A0MB limit.`
      );
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    setScanningFile(true);
    setErrorMessage(null);
    setLiveStatus('Scanning uploaded image for QR code…');

    try {
      const decodedText = await decodeQrFromImageFile(file);
      if (decodedText) {
        const extracted = extractCertificateCode(decodedText);
        if (extracted.length >= 4) {
          setLiveStatus(`QR code read from image: ${extracted}.`);
          onCodeDetected(extracted);
          return;
        }
        setErrorMessage(
          'A QR code was detected, but it does not contain a valid TSL certificate code. Enter the code manually instead.'
        );
      } else {
        setErrorMessage(
          'No readable QR code was found in that image. Ensure the QR seal is clear and well lit, or enter the certificate code manually.'
        );
        setLiveStatus('No readable QR code found in image.');
      }
    } catch {
      setErrorMessage(
        'No readable QR code was found in that image. Ensure the QR seal is clear and well lit, or enter the certificate code manually.'
      );
      setLiveStatus('No readable QR code found in image.');
    } finally {
      setScanningFile(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className="w-full max-w-lg bg-white p-0"
      {...getClosedByProps('any')}
    >
      <div className="flex max-h-[92dvh] flex-col">
        <div className="visually-hidden" role="status" aria-live="polite" aria-atomic="true">
          {liveStatus}
        </div>

        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 bg-[#024526] px-5 py-4 text-white sm:px-6">
          <div className="flex items-center gap-3">
            <QrCode className="h-5 w-5 shrink-0 text-emerald-300" strokeWidth={1.75} aria-hidden="true" />
            <div>
              <h2 id={titleId} className="text-base font-bold text-white sm:text-lg">
                Scan Certificate QR Code
              </h2>
              <p className="text-xs text-emerald-100">
                Hold the printed or digital certificate QR seal within view.
              </p>
            </div>
          </div>
          <button
            type="button"
            autoFocus
            onClick={handleClose}
            aria-label="Close QR scanner"
            className="inline-flex h-11 w-11 shrink-0 touch-manipulation items-center justify-center rounded-xl text-emerald-100 transition-colors hover:bg-white/15 hover:text-white"
          >
            <X className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5 sm:p-6">
          <NativeQrScanner
            active={open && !scanningFile}
            paused={scanningFile}
            onScan={handleCameraScan}
            onError={handleCameraError}
          />

          {errorMessage ? (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs leading-relaxed text-amber-950"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309]" strokeWidth={1.75} aria-hidden="true" />
              <p>{errorMessage}</p>
            </div>
          ) : null}

          {/* Fallback Options: Image Upload & Manual Entry */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
            <p className="text-xs font-semibold text-slate-800">Alternative Credential Lookup</p>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              If your device does not have a camera or permission is restricted, upload a screenshot
              or photo of the QR seal, or enter the printed certificate code directly.
            </p>

            <div className="mt-3 flex flex-wrap items-center gap-2.5">
              <label
                htmlFor={fileInputId}
                className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 transition-colors hover:border-[#0C6460] hover:text-[#0C6460]"
              >
                {scanningFile ? (
                  <Loader2 className="h-4 w-4 motion-safe:animate-spin" strokeWidth={1.75} aria-hidden="true" />
                ) : (
                  <ImageUp className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                )}
                <span>{scanningFile ? 'Reading Image…' : 'Scan QR from Image'}</span>
                <input
                  ref={fileInputRef}
                  id={fileInputId}
                  type="file"
                  accept="image/*"
                  disabled={scanningFile}
                  onChange={(e) => void handleFileScan(e)}
                  className="visually-hidden"
                />
              </label>

              <Button
                variant="ghost"
                size="md"
                onClick={() => {
                  onFallbackToManual();
                }}
                iconLeft={<Keyboard className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
              >
                Enter Code Manually
              </Button>
            </div>
          </div>
        </div>
      </div>
    </dialog>
  );
}
