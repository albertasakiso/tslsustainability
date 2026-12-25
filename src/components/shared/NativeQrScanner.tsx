import { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CameraOff,
  Flashlight,
  FlashlightOff,
  RefreshCw,
  SwitchCamera,
} from 'lucide-react';

export interface NativeQrScannerProps {
  onScan: (decodedText: string) => void;
  onError?: (error: string) => void;
  active?: boolean;
  paused?: boolean;
  className?: string;
}

interface BarcodeDetectorInstance {
  detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>;
}

interface BarcodeDetectorCtor {
  new (options?: { formats?: string[] }): BarcodeDetectorInstance;
  getSupportedFormats?: () => Promise<string[]>;
}

interface MediaTrackCapabilitiesWithTorch extends MediaTrackCapabilities {
  torch?: boolean;
}

type JsQrFn = (
  data: Uint8ClampedArray,
  width: number,
  height: number,
  options?: { inversionAttempts?: 'dontInvert' | 'onlyInvert' | 'attemptBoth' | 'invertFirst' }
) => { data: string } | null;

async function createHardwareQrDetector(): Promise<BarcodeDetectorInstance | null> {
  if (typeof window === 'undefined') return null;
  const ctor = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
  if (typeof ctor !== 'function') return null;
  try {
    if (typeof ctor.getSupportedFormats === 'function') {
      const formats = await ctor.getSupportedFormats();
      if (!formats.includes('qr_code')) return null;
    }
    return new ctor({ formats: ['qr_code'] });
  } catch {
    return null;
  }
}

async function loadJsQrFallback(): Promise<JsQrFn> {
  const mod = await import('jsqr');
  return (mod.default ?? mod) as unknown as JsQrFn;
}

/**
 * Decodes a QR code from an uploaded image File using hardware BarcodeDetector
 * when supported, falling back cleanly to lazy-loaded jsQR canvas decoding.
 */
export async function decodeQrFromImageFile(file: File): Promise<string | null> {
  const detector = await createHardwareQrDetector();
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read the selected image file.'));
      el.src = objectUrl;
    });

    if (detector) {
      try {
        const codes = await detector.detect(img);
        const match = codes.find((c) => typeof c.rawValue === 'string' && c.rawValue.trim().length > 0);
        if (match?.rawValue) return match.rawValue.trim();
      } catch {
        // Fall through to canvas + jsQR
      }
    }

    const maxDim = 1400;
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const width = Math.max(1, Math.round((img.naturalWidth || 640) * scale));
    const height = Math.max(1, Math.round((img.naturalHeight || 640) * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, width, height);
    const imageData = ctx.getImageData(0, 0, width, height);
    const jsQR = await loadJsQrFallback();
    const decoded = jsQR(imageData.data, width, height, { inversionAttempts: 'attemptBoth' });
    return decoded?.data?.trim() || null;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

const SCAN_COOLDOWN_MS = 1500;
const FRAME_INTERVAL_MS = 180;

export function NativeQrScanner({
  onScan,
  onError,
  active = true,
  paused = false,
  className = '',
}: NativeQrScannerProps) {
  const selectId = useId();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const detectorRef = useRef<BarcodeDetectorInstance | null>(null);
  const jsQrRef = useRef<JsQrFn | null>(null);
  const lastFrameTsRef = useRef<number>(0);
  const lastScanRef = useRef<{ value: string; ts: number }>({ value: '', ts: 0 });
  const scanningFrameRef = useRef<boolean>(false);

  const onScanRef = useRef(onScan);
  const onErrorRef = useRef(onError);
  const pausedRef = useRef(paused);

  useEffect(() => {
    onScanRef.current = onScan;
  }, [onScan]);
  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);
  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  const [engineLabel, setEngineLabel] = useState<'Hardware Scanner' | 'Standard Camera Scanner' | null>(
    null
  );
  const [status, setStatus] = useState<'idle' | 'starting' | 'running' | 'error'>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [restartNonce, setRestartNonce] = useState(0);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    const stream = streamRef.current;
    if (stream) {
      for (const track of stream.getTracks()) {
        try {
          track.stop();
        } catch {
          // Ignore track stop errors
        }
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      try {
        videoRef.current.pause();
        videoRef.current.srcObject = null;
      } catch {
        // Ignore media element cleanup errors
      }
    }
    setTorchSupported(false);
    setTorchOn(false);
    scanningFrameRef.current = false;
  }, []);

  const toggleTorch = useCallback(async () => {
    const stream = streamRef.current;
    const videoTrack = stream?.getVideoTracks()[0];
    if (!videoTrack || !torchSupported) return;
    const nextState = !torchOn;
    try {
      await videoTrack.applyConstraints({
        advanced: [{ torch: nextState } as MediaTrackConstraintSet],
      });
      setTorchOn(nextState);
    } catch {
      setTorchSupported(false);
    }
  }, [torchSupported, torchOn]);

  const cycleCamera = useCallback(() => {
    if (cameras.length <= 1) return;
    const currentIdx = cameras.findIndex((c) => c.deviceId === selectedDeviceId);
    const nextIdx = (currentIdx + 1) % cameras.length;
    setSelectedDeviceId(cameras[nextIdx]?.deviceId ?? '');
  }, [cameras, selectedDeviceId]);

  useEffect(() => {
    if (!active) {
      stopCamera();
      setStatus('idle');
      setErrorMessage(null);
      return;
    }

    let cancelled = false;

    async function startCamera() {
      stopCamera();
      setStatus('starting');
      setErrorMessage(null);

      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        const msg =
          'Camera access is not available in this browser context. Use HTTPS or manual code entry.';
        if (!cancelled) {
          setStatus('error');
          setErrorMessage(msg);
          onErrorRef.current?.(msg);
        }
        return;
      }

      try {
        // Resolve hardware BarcodeDetector first (0 KB extra JS on Chrome/Edge/Android)
        if (!detectorRef.current && !jsQrRef.current) {
          const hwDetector = await createHardwareQrDetector();
          if (hwDetector) {
            detectorRef.current = hwDetector;
            if (!cancelled) setEngineLabel('Hardware Scanner');
          } else {
            jsQrRef.current = await loadJsQrFallback();
            if (!cancelled) setEngineLabel('Standard Camera Scanner');
          }
        } else if (!cancelled) {
          setEngineLabel(detectorRef.current ? 'Hardware Scanner' : 'Standard Camera Scanner');
        }

        const videoConstraints: MediaTrackConstraints = selectedDeviceId
          ? {
              deviceId: { exact: selectedDeviceId },
              width: { ideal: 1280 },
              height: { ideal: 720 },
            }
          : {
              facingMode: { ideal: 'environment' },
              width: { ideal: 1280 },
              height: { ideal: 720 },
            };

        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: videoConstraints,
            audio: false,
          });
        } catch {
          // Fallback to any available camera if exact constraint failed
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        }

        if (cancelled) {
          for (const t of stream.getTracks()) t.stop();
          return;
        }

        streamRef.current = stream;

        // Check torch support and enumerate available video inputs cleanly
        const videoTrack = stream.getVideoTracks()[0];
        if (videoTrack) {
          const trackSettings = videoTrack.getSettings?.();
          if (!selectedDeviceId && trackSettings?.deviceId) {
            setSelectedDeviceId(trackSettings.deviceId);
          }
          if (typeof videoTrack.getCapabilities === 'function') {
            const caps = videoTrack.getCapabilities() as MediaTrackCapabilitiesWithTorch;
            setTorchSupported(Boolean(caps?.torch));
          }
        }

        if (typeof navigator.mediaDevices.enumerateDevices === 'function') {
          try {
            const allDevices = await navigator.mediaDevices.enumerateDevices();
            const videoInputs = allDevices.filter((d) => d.kind === 'videoinput');
            if (!cancelled) setCameras(videoInputs);
          } catch {
            // Ignore enumeration failure
          }
        }

        const videoEl = videoRef.current;
        if (!videoEl) {
          stopCamera();
          return;
        }
        videoEl.srcObject = stream;
        videoEl.setAttribute('playsinline', 'true');
        await videoEl.play();

        if (cancelled) {
          stopCamera();
          return;
        }

        setStatus('running');

        const scanLoop = (ts: number) => {
          if (cancelled) return;
          rafRef.current = window.requestAnimationFrame(scanLoop);

          if (pausedRef.current || scanningFrameRef.current) return;
          if (ts - lastFrameTsRef.current < FRAME_INTERVAL_MS) return;

          const v = videoRef.current;
          if (!v || v.readyState < 2 || v.videoWidth === 0 || v.videoHeight === 0) return;

          lastFrameTsRef.current = ts;
          scanningFrameRef.current = true;

          void (async () => {
            try {
              let decoded: string | null = null;
              if (detectorRef.current) {
                const barcodes = await detectorRef.current.detect(v);
                const first = barcodes.find(
                  (b) => typeof b.rawValue === 'string' && b.rawValue.trim().length > 0
                );
                decoded = first?.rawValue?.trim() ?? null;
              } else if (jsQrRef.current) {
                let canvas = canvasRef.current;
                if (!canvas) {
                  canvas = document.createElement('canvas');
                  canvasRef.current = canvas;
                }
                const targetW = Math.min(720, v.videoWidth);
                const targetH = Math.max(1, Math.round((v.videoHeight / v.videoWidth) * targetW));
                if (canvas.width !== targetW || canvas.height !== targetH) {
                  canvas.width = targetW;
                  canvas.height = targetH;
                }
                const ctx = canvas.getContext('2d', { willReadFrequently: true });
                if (ctx) {
                  ctx.drawImage(v, 0, 0, targetW, targetH);
                  const imgData = ctx.getImageData(0, 0, targetW, targetH);
                  const result = jsQrRef.current(imgData.data, targetW, targetH, {
                    inversionAttempts: 'dontInvert',
                  });
                  decoded = result?.data?.trim() ?? null;
                }
              }

              if (decoded && !cancelled && !pausedRef.current) {
                const now = Date.now();
                const prev = lastScanRef.current;
                if (decoded !== prev.value || now - prev.ts >= SCAN_COOLDOWN_MS) {
                  lastScanRef.current = { value: decoded, ts: now };
                  onScanRef.current(decoded);
                }
              }
            } catch {
              // Ignore transient single-frame decode errors
            } finally {
              scanningFrameRef.current = false;
            }
          })();
        };

        rafRef.current = window.requestAnimationFrame(scanLoop);
      } catch (err) {
        stopCamera();
        const raw = err instanceof Error ? err.message : '';
        const friendly =
          /NotAllowedError|Permission|denied/i.test(raw)
            ? 'Camera permission was denied. Allow camera access in your browser settings and retry.'
            : /NotFoundError|DevicesNotFound/i.test(raw)
              ? 'No camera device was detected on this device.'
              : raw || 'Unable to start the camera QR scanner.';
        if (!cancelled) {
          setStatus('error');
          setErrorMessage(friendly);
          onErrorRef.current?.(friendly);
        }
      }
    }

    void startCamera();
    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [active, selectedDeviceId, restartNonce, stopCamera]);

  return (
    <div className={`space-y-3 ${className}`}>
      {/* Camera Viewport + Precision Viewfinder Overlay */}
      <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl border border-slate-300 bg-slate-950">
        <video
          ref={videoRef}
          muted
          playsInline
          aria-label="Live QR code camera viewfinder"
          className={`h-full w-full object-cover ${status === 'running' ? 'opacity-100' : 'opacity-0'}`}
        />

        {/* Viewfinder corner brackets when camera is active */}
        {status === 'running' ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex items-center justify-center p-8"
          >
            <div
              className={`relative h-48 w-48 max-w-[70%] max-h-[70%] rounded-2xl border-2 ${
                paused ? 'border-amber-300/80' : 'border-emerald-300/90'
              } shadow-[0_0_0_9999px_rgba(2,44,34,0.34)]`}
            >
              <span className="absolute -top-0.5 -left-0.5 h-6 w-6 rounded-tl-xl border-t-4 border-l-4 border-white" />
              <span className="absolute -top-0.5 -right-0.5 h-6 w-6 rounded-tr-xl border-t-4 border-r-4 border-white" />
              <span className="absolute -bottom-0.5 -left-0.5 h-6 w-6 rounded-bl-xl border-b-4 border-l-4 border-white" />
              <span className="absolute -right-0.5 -bottom-0.5 h-6 w-6 rounded-br-xl border-r-4 border-b-4 border-white" />
            </div>
          </div>
        ) : null}

        {/* Scanner engine badge + paused pill */}
        {status === 'running' && engineLabel ? (
          <div className="pointer-events-none absolute top-3 left-3 flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-950/80 px-3 py-1 text-[11px] font-semibold text-emerald-100 backdrop-blur-xs">
              <span
                aria-hidden="true"
                className={`h-2 w-2 rounded-full ${paused ? 'bg-amber-400' : 'bg-emerald-400'}`}
              />
              {paused ? 'Scanner Paused' : engineLabel}
            </span>
          </div>
        ) : null}

        {/* Starting overlay */}
        {status === 'starting' ? (
          <div
            role="status"
            aria-live="polite"
            className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-slate-950/90 px-5 text-center text-white"
          >
            <div className="h-8 w-8 rounded-full border-2 border-emerald-400 border-t-transparent motion-safe:animate-spin" />
            <p className="text-sm font-semibold">Starting camera scanner…</p>
          </div>
        ) : null}

        {/* Idle overlay */}
        {status === 'idle' ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-900 px-5 text-center text-slate-200">
            <CameraOff className="h-8 w-8 text-slate-400" strokeWidth={1.75} aria-hidden="true" />
            <p className="text-sm font-semibold">Camera scanner inactive</p>
          </div>
        ) : null}

        {/* Error overlay */}
        {status === 'error' ? (
          <div
            role="alert"
            className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-slate-950/95 px-6 text-center text-white"
          >
            <AlertCircle className="h-8 w-8 text-amber-300" strokeWidth={1.75} aria-hidden="true" />
            <p className="max-w-sm text-sm leading-relaxed text-slate-100">
              {errorMessage || 'Camera could not be started.'}
            </p>
            <button
              type="button"
              onClick={() => setRestartNonce((n) => n + 1)}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#0C6460] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#024526]"
            >
              <RefreshCw className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              <span>Retry Camera</span>
            </button>
          </div>
        ) : null}
      </div>

      {/* Camera Device Switcher & Torch Controls */}
      {status === 'running' ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            {cameras.length > 1 ? (
              <>
                <label htmlFor={selectId} className="visually-hidden">
                  Select camera device
                </label>
                <select
                  id={selectId}
                  value={selectedDeviceId}
                  onChange={(e) => setSelectedDeviceId(e.target.value)}
                  className="min-h-11 max-w-[220px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800"
                >
                  {cameras.map((cam, idx) => (
                    <option key={cam.deviceId || idx} value={cam.deviceId}>
                      {cam.label || `Camera ${idx + 1}`}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={cycleCamera}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 transition-colors hover:border-[#0C6460] hover:bg-[#EFFDFC] hover:text-[#024526]"
                >
                  <SwitchCamera className="h-4 w-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                  <span>Switch Camera</span>
                </button>
              </>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600">
                <Camera className="h-4 w-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                <span>{engineLabel || 'Camera active'} · Hold QR steady inside frame</span>
              </span>
            )}
          </div>

          {torchSupported ? (
            <button
              type="button"
              onClick={() => void toggleTorch()}
              aria-pressed={torchOn}
              className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors ${
                torchOn
                  ? 'border-amber-500 bg-amber-50 text-amber-900'
                  : 'border-slate-300 bg-white text-slate-800 hover:border-[#0C6460] hover:text-[#024526]'
              }`}
            >
              {torchOn ? (
                <>
                  <FlashlightOff className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  <span>Torch On</span>
                </>
              ) : (
                <>
                  <Flashlight className="h-4 w-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                  <span>Torch</span>
                </>
              )}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
