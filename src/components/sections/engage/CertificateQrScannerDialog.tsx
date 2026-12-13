import { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  ImageUp,
  Keyboard,
  Loader2,
  QrCode,
  RefreshCw,
  X,
} from 'lucide-react';
import { getClosedByProps, useModalDialog } from '../../../lib/dialog';
import { Button } from '../../ui';
import { extractCertificateCode, formatFileSize } from './engageUtils';

interface CertificateQrScannerDialogProps {
  open: boolean;
  onClose: () => void;
  onCodeDetected: (code: string) => void;
  onFallbackToManual: () => void;
}

interface CameraOption {
  id: string;
  label: string;
}

const MAX_QR_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB

export function CertificateQrScannerDialog({
  open,
  onClose,
  onCodeDetected,
  onFallbackToManual,
}: CertificateQrScannerDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const scannerRef = useRef<import('html5-qrcode').Html5Qrcode | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const isOpenRef = useRef(open);
  const startSeqRef = useRef(0);
  const titleId = useId();
  const fileInputId = useId();
  const cameraSelectId = useId();
  const regionId = useId().replace(/:/g, '-');

  isOpenRef.current = open;

  const [cameraState, setCameraState] = useState<'idle' | 'starting' | 'scanning' | 'unavailable'>(
    'idle'
  );
  const [cameras, setCameras] = useState<CameraOption[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [scanningFile, setScanningFile] = useState(false);
  const [liveStatus, setLiveStatus] = useState('');

  const stopCamera = useCallback(async () => {
    startSeqRef.current += 1;
    const instance = scannerRef.current;
    scannerRef.current = null;
    if (!instance) return;
    try {
      if (instance.isScanning) {
        await instance.stop();
      }
    } catch {
      // Ignore already-stopped errors
    }
    try {
      instance.clear();
    } catch {
      // Ignore DOM clear errors
    }
  }, []);

  const handleClose = useCallback(() => {
    isOpenRef.current = false;
    void stopCamera();
    onClose();
  }, [stopCamera, onClose]);

  useModalDialog(dialogRef, open, handleClose, { lightDismiss: true });

  const startScanner = useCallback(
    async (preferredCameraId?: string) => {
      if (typeof window === 'undefined' || !isOpenRef.current) return;
      await stopCamera();
      if (!isOpenRef.current) return;
      const seq = ++startSeqRef.current;

      if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
        setCameraState('unavailable');
        setErrorMessage(
          'Camera access is not available in this browser. Upload a certificate image containing the QR code or enter the code manually.'
        );
        setLiveStatus('Camera unavailable. File upload and manual entry are available.');
        return;
      }

      setCameraState('starting');
      setErrorMessage(null);
      setLiveStatus('Starting camera for QR code scanning…');

      try {
        const { Html5Qrcode } = await import('html5-qrcode');
        if (!isOpenRef.current || seq !== startSeqRef.current) return;

        const regionEl = document.getElementById(`tsl-qr-reader-${regionId}`);
        if (!regionEl) return;

        // Discover available cameras (may trigger browser permission prompt)
        let cameraList: CameraOption[] = [];
        try {
          const devices = await Html5Qrcode.getCameras();
          if (!isOpenRef.current || seq !== startSeqRef.current) return;
          cameraList = devices.map((d, idx) => ({
            id: d.id,
            label: d.label || `Camera ${idx + 1}`,
          }));
          setCameras(cameraList);
        } catch {
          if (!isOpenRef.current || seq !== startSeqRef.current) return;
          // Proceed with facingMode constraint even if enumeration is restricted
        }

        const scanner = new Html5Qrcode(`tsl-qr-reader-${regionId}`, { verbose: false });
        scannerRef.current = scanner;

        const chosenId =
          preferredCameraId ||
          cameraList.find((c) => /back|rear|environment/i.test(c.label))?.id ||
          cameraList[0]?.id;

        if (chosenId) {
          setSelectedCameraId(chosenId);
        }

        const cameraConstraint: string | MediaTrackConstraints = chosenId
          ? chosenId
          : { facingMode: 'environment' };

        await scanner.start(
          cameraConstraint,
          {
            fps: 10,
            qrbox: { width: 220, height: 220 },
            aspectRatio: 1.333,
          },
          (decodedText) => {
            if (!isOpenRef.current || seq !== startSeqRef.current) return;
            const extracted = extractCertificateCode(decodedText);
            if (extracted.length >= 4) {
              setLiveStatus(`QR code read: ${extracted}. Verifying certificate…`);
              void stopCamera();
              onCodeDetected(extracted);
            }
          },
          () => {
            // Normal per-frame no-QR-found callback; ignore noise
          }
        );

        // If dialog closed or another start superseded while scanner.start() was awaiting permission/stream, stop immediately
        if (!isOpenRef.current || seq !== startSeqRef.current) {
          try {
            if (scanner.isScanning) await scanner.stop();
          } catch {
            // ignore
          }
          try {
            scanner.clear();
          } catch {
            // ignore
          }
          if (scannerRef.current === scanner) {
            scannerRef.current = null;
          }
          return;
        }

        setCameraState('scanning');
        setLiveStatus('Camera active. Position the certificate QR code inside the frame.');
      } catch {
        await stopCamera();
        if (!isOpenRef.current || seq !== startSeqRef.current) return;
        setCameraState('unavailable');
        setErrorMessage(
          'Camera permission was declined or no camera was detected. You can upload an image of the certificate QR code or enter the code manually.'
        );
        setLiveStatus('Camera could not be started.');
      }
    },
    [regionId, stopCamera, onCodeDetected]
  );

  useEffect(() => {
    if (!open) {
      void stopCamera();
      setCameraState('idle');
      setErrorMessage(null);
      return;
    }

    const timer = window.setTimeout(() => {
      void startScanner();
    }, 80);

    return () => {
      window.clearTimeout(timer);
      void stopCamera();
    };
  }, [open, startScanner, stopCamera]);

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
      await stopCamera();
      const { Html5Qrcode } = await import('html5-qrcode');
      const fileScanner = new Html5Qrcode(`tsl-qr-file-${regionId}`, { verbose: false });
      try {
        const decodedText = await fileScanner.scanFile(file, false);
        const extracted = extractCertificateCode(decodedText);
        if (extracted.length >= 4) {
          setLiveStatus(`QR code read from image: ${extracted}.`);
          onCodeDetected(extracted);
        } else {
          setErrorMessage(
            'A QR code was detected, but it does not contain a valid TSL certificate code. Enter the code manually instead.'
          );
        }
      } finally {
        try {
          fileScanner.clear();
        } catch {
          // Ignore clear errors
        }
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
          {/* Camera Selector when multiple cameras exist */}
          {cameras.length > 1 && cameraState === 'scanning' ? (
            <div>
              <label htmlFor={cameraSelectId} className="block text-xs font-semibold text-slate-700">
                Active Camera
              </label>
              <select
                id={cameraSelectId}
                value={selectedCameraId}
                onChange={(e) => {
                  const nextCam = e.target.value;
                  setSelectedCameraId(nextCam);
                  void startScanner(nextCam);
                }}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              >
                {cameras.map((cam) => (
                  <option key={cam.id} value={cam.id}>
                    {cam.label}
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          {/* Camera Viewport */}
          <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-950">
            <div
              id={`tsl-qr-reader-${regionId}`}
              className="min-h-[260px] w-full"
            />

            {cameraState === 'starting' ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-950/90 p-6 text-center text-sm text-slate-100">
                <Loader2 className="h-6 w-6 text-emerald-300 motion-safe:animate-spin" strokeWidth={1.75} aria-hidden="true" />
                <span>Starting camera…</span>
              </div>
            ) : null}

            {cameraState === 'unavailable' ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-slate-900 p-6 text-center text-white">
                <Camera className="h-6 w-6 text-slate-300" strokeWidth={1.75} aria-hidden="true" />
                <p className="max-w-xs text-sm font-semibold">Camera Scanner Unavailable</p>
                <Button
                  variant="inverse"
                  size="md"
                  onClick={() => void startScanner()}
                  iconLeft={<RefreshCw className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
                >
                  Retry Camera Access
                </Button>
              </div>
            ) : null}
          </div>

          {/* Hidden scratch target required by html5-qrcode scanFile */}
          <div id={`tsl-qr-file-${regionId}`} className="hidden" aria-hidden="true" />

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
            <p className="text-xs font-semibold text-slate-800">Alternative Verification Options</p>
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
                  onChange={handleFileScan}
                  className="visually-hidden"
                />
              </label>

              <Button
                variant="ghost"
                size="md"
                onClick={() => {
                  void stopCamera();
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
