import {
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Image as ImageIcon,
  Link2,
  Loader2,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  formatFileSize,
  uploadImageAsWebp,
  type UploadedMediaItem,
} from '../../lib/mediaUpload';

export type { UploadedMediaItem };

export type ImageAspectHint = 'photo' | 'logo' | 'poster' | 'banner' | 'square';

export interface AdminImageUploaderProps {
  label: string;
  value: string;
  onChange: (url: string, meta?: UploadedMediaItem) => void;
  folder: string;
  hint?: string;
  aspectHint?: ImageAspectHint;
  maxWidth?: number;
  disabled?: boolean;
  allowUrlFallback?: boolean;
  placeholder?: string;
}

const ACCEPTED_IMAGE_TYPES = 'image/webp,image/jpeg,image/png,image/avif,image/gif,image/svg+xml';

function getSavingsText(originalBytes: number, webpBytes: number, contentType: string): string {
  const formatLabel = contentType === 'image/svg+xml' ? 'SVG' : 'WebP';
  if (originalBytes <= 0) return `${formatFileSize(webpBytes)} ${formatLabel}`;
  const pct = Math.round(((originalBytes - webpBytes) / originalBytes) * 100);
  if (pct > 0) {
    return `${formatFileSize(originalBytes)} → ${formatFileSize(webpBytes)} ${formatLabel} (−${pct}%)`;
  }
  return `${formatFileSize(webpBytes)} ${formatLabel}`;
}

export function AdminImageUploader({
  label,
  value,
  onChange,
  folder,
  hint,
  aspectHint = 'photo',
  maxWidth,
  disabled = false,
  allowUrlFallback = true,
  placeholder = 'https://…/storage/v1/object/public/tsl-media/…',
}: AdminImageUploaderProps) {
  const id = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [isDragging, setIsDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState(false);
  const [lastUpload, setLastUpload] = useState<UploadedMediaItem | null>(null);
  const [showUrlInput, setShowUrlInput] = useState(false);
  const lastUploadedUrlRef = useRef<string | null>(null);

  useEffect(() => {
    setPreviewError(false);
    if (value !== lastUploadedUrlRef.current) {
      setLastUpload(null);
    }
  }, [value]);

  const isContain = aspectHint === 'logo' || aspectHint === 'poster';
  const effectiveMaxWidth = maxWidth ?? (aspectHint === 'logo' ? 1200 : 1920);

  const previewHeightClass =
    aspectHint === 'logo'
      ? 'h-28'
      : aspectHint === 'poster'
        ? 'h-60'
        : aspectHint === 'banner'
          ? 'h-36'
          : aspectHint === 'square'
            ? 'h-44'
            : 'h-44';

  const processFile = async (file: File | undefined | null) => {
    if (!file || disabled || uploading) return;
    setError(null);
    setPreviewError(false);
    setUploading(true);

    try {
      const uploaded = await uploadImageAsWebp(file, folder, {
        maxWidth: effectiveMaxWidth,
        maxHeight: effectiveMaxWidth,
        quality: 0.85,
      });
      lastUploadedUrlRef.current = uploaded.url;
      setLastUpload(uploaded);
      onChange(uploaded.url, uploaded);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload image.');
    } finally {
      setUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    void processFile(file);
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!disabled && !uploading) {
      setIsDragging(true);
    }
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (disabled || uploading) return;
    const file = e.dataTransfer.files?.[0];
    void processFile(file);
  };

  const handleClear = () => {
    lastUploadedUrlRef.current = null;
    setError(null);
    setLastUpload(null);
    setPreviewError(false);
    onChange('');
  };

  const hasValue = Boolean(value && value.trim());

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor={`${id}-file`} className="block text-xs font-semibold text-slate-700">
          {label}
        </label>
        {lastUpload && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded-full bg-emerald-50 text-[#024526] border border-emerald-200 tabular-nums">
            <CheckCircle2 className="w-3 h-3 shrink-0" strokeWidth={2} aria-hidden="true" />
            {getSavingsText(lastUpload.originalBytes, lastUpload.webpBytes, lastUpload.contentType)}
          </span>
        )}
      </div>

      <input
        ref={fileInputRef}
        id={`${id}-file`}
        type="file"
        accept={ACCEPTED_IMAGE_TYPES}
        disabled={disabled || uploading}
        onChange={handleFileChange}
        className="sr-only"
      />

      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`rounded-xl border-2 border-dashed transition-colors ${
          isDragging
            ? 'border-[#0C6460] bg-[#EFFDFC]'
            : 'border-slate-300 bg-slate-50/70 hover:border-slate-400'
        } ${disabled ? 'opacity-60 pointer-events-none' : ''}`}
      >
        {hasValue && !previewError ? (
          <div className="p-3 space-y-3">
            <div
              className={`relative w-full ${previewHeightClass} rounded-lg overflow-hidden border border-slate-200 ${
                isContain ? 'bg-slate-100/90 flex items-center justify-center p-2' : 'bg-slate-100'
              }`}
            >
              <img
                src={value}
                alt={`${label} preview`}
                onError={() => setPreviewError(true)}
                className={
                  isContain
                    ? 'max-h-full max-w-full object-contain'
                    : 'w-full h-full object-cover'
                }
              />
              {uploading && (
                <div className="absolute inset-0 bg-slate-900/55 flex flex-col items-center justify-center gap-2 text-white text-xs font-semibold">
                  <Loader2
                    className="w-5 h-5 motion-safe:animate-spin"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span>Converting to WebP &amp; uploading…</span>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={disabled || uploading}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] focus-visible:ring-offset-2"
                >
                  <Upload className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                  {uploading ? 'Uploading…' : 'Replace Image'}
                </button>
                <button
                  type="button"
                  disabled={disabled || uploading}
                  onClick={handleClear}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 text-xs font-semibold text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700"
                >
                  <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                  Clear
                </button>
              </div>
              {lastUpload && lastUpload.width > 0 && (
                <span className="text-[11px] text-slate-600 tabular-nums">
                  {lastUpload.width} × {lastUpload.height}px
                </span>
              )}
            </div>
          </div>
        ) : (
          <div className="px-4 py-5 flex flex-col items-center justify-center text-center gap-2.5">
            <div className="w-10 h-10 rounded-full bg-white border border-slate-200 flex items-center justify-center text-[#0C6460] shadow-xs">
              {uploading ? (
                <Loader2
                  className="w-5 h-5 motion-safe:animate-spin"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
              ) : (
                <ImageIcon className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />
              )}
            </div>
            <div className="space-y-0.5">
              <p className="text-xs font-semibold text-slate-800">
                {uploading
                  ? 'Converting to WebP & uploading to Supabase Storage…'
                  : 'Drop an image here or browse to upload as WebP'}
              </p>
              <p className="text-[11px] text-slate-600">
                {previewError && hasValue
                  ? 'Preview could not load for the current URL. Upload a replacement or check the URL below.'
                  : 'JPEG, PNG, WebP, AVIF, or SVG · Auto-converted to WebP (max 15 MB)'}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                disabled={disabled || uploading}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] focus-visible:ring-offset-2"
              >
                <Upload className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                {uploading ? 'Uploading…' : 'Choose Image'}
              </button>
              {hasValue && previewError && (
                <button
                  type="button"
                  disabled={disabled || uploading}
                  onClick={handleClear}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 text-xs font-semibold text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700"
                >
                  <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                  Clear URL
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {hint && <p className="text-[11px] text-slate-600 leading-relaxed">{hint}</p>}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 px-3 py-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-900"
        >
          <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" strokeWidth={1.75} aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {allowUrlFallback && (
        <div>
          <button
            type="button"
            aria-expanded={showUrlInput}
            aria-controls={`${id}-url-panel`}
            onClick={() => setShowUrlInput((prev) => !prev)}
            className="inline-flex items-center gap-1.5 min-h-[44px] px-2 text-xs font-semibold text-slate-700 hover:text-[#0C6460] rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
          >
            <Link2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>Or paste existing Storage URL</span>
            {showUrlInput ? (
              <ChevronUp className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
            )}
          </button>

          {showUrlInput && (
            <div id={`${id}-url-panel`} className="mt-1.5">
              <label htmlFor={`${id}-url`} className="sr-only">
                {label} URL
              </label>
              <input
                id={`${id}-url`}
                type="url"
                disabled={disabled}
                value={value}
                onChange={(e) => {
                  setPreviewError(false);
                  setLastUpload(null);
                  onChange(e.target.value);
                }}
                placeholder={placeholder}
                className="w-full min-h-[44px] px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export interface AdminMultiImageUploaderProps {
  folder: string;
  onUploaded: (items: UploadedMediaItem[]) => void | Promise<void>;
  disabled?: boolean;
  label?: string;
  hint?: string;
  maxWidth?: number;
}

export function AdminMultiImageUploader({
  folder,
  onUploaded,
  disabled = false,
  label = 'Batch Upload Photos (Auto WebP)',
  hint = 'Select or drop multiple photos at once. Each photo is converted to WebP in your browser and uploaded directly to Supabase Storage.',
  maxWidth = 1920,
}: AdminMultiImageUploaderProps) {
  const id = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [isDragging, setIsDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState<{ current: number; total: number; fileName: string } | null>(null);
  const [summary, setSummary] = useState<{
    count: number;
    originalBytes: number;
    webpBytes: number;
  } | null>(null);
  const [errors, setErrors] = useState<string[]>([]);

  const processFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0 || disabled || uploading) return;

    setUploading(true);
    setErrors([]);
    setSummary(null);

    const uploaded: UploadedMediaItem[] = [];
    const nextErrors: string[] = [];

    try {
      for (let i = 0; i < files.length; i += 1) {
        const file = files[i];
        setProgress({ current: i + 1, total: files.length, fileName: file.name });
        try {
          const item = await uploadImageAsWebp(file, folder, {
            maxWidth,
            maxHeight: maxWidth,
            quality: 0.85,
          });
          uploaded.push(item);
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Upload failed';
          nextErrors.push(`${file.name}: ${msg}`);
        }
      }

      if (uploaded.length > 0) {
        const totalOrig = uploaded.reduce((sum, item) => sum + item.originalBytes, 0);
        const totalWebp = uploaded.reduce((sum, item) => sum + item.webpBytes, 0);
        try {
          await onUploaded(uploaded);
          setSummary({
            count: uploaded.length,
            originalBytes: totalOrig,
            webpBytes: totalWebp,
          });
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Failed to save uploaded images.';
          nextErrors.push(msg);
        }
      }

      setErrors(nextErrors);
    } finally {
      setProgress(null);
      setUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor={`${id}-multi`} className="block text-xs font-semibold text-slate-700">
          {label}
        </label>
        {summary && (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 text-[11px] font-semibold rounded-full bg-emerald-50 text-[#024526] border border-emerald-200 tabular-nums">
            <CheckCircle2 className="w-3 h-3 shrink-0" strokeWidth={2} aria-hidden="true" />
            {summary.count} uploaded ·{' '}
            {getSavingsText(summary.originalBytes, summary.webpBytes, 'image/webp')}
          </span>
        )}
      </div>

      <input
        ref={fileInputRef}
        id={`${id}-multi`}
        type="file"
        multiple
        accept={ACCEPTED_IMAGE_TYPES}
        disabled={disabled || uploading}
        onChange={(e) => {
          if (e.target.files) {
            void processFiles(e.target.files);
          }
        }}
        className="sr-only"
      />

      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled && !uploading) setIsDragging(true);
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          setIsDragging(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          if (!disabled && !uploading && e.dataTransfer.files?.length) {
            void processFiles(e.dataTransfer.files);
          }
        }}
        className={`rounded-xl border-2 border-dashed px-5 py-6 text-center transition-colors ${
          isDragging
            ? 'border-[#0C6460] bg-[#EFFDFC]'
            : 'border-slate-300 bg-slate-50/70 hover:border-slate-400'
        } ${disabled ? 'opacity-60 pointer-events-none' : ''}`}
      >
        <div className="flex flex-col items-center gap-2.5">
          <div className="w-11 h-11 rounded-full bg-white border border-slate-200 flex items-center justify-center text-[#0C6460]">
            {uploading ? (
              <Loader2
                className="w-5 h-5 motion-safe:animate-spin"
                strokeWidth={1.75}
                aria-hidden="true"
              />
            ) : (
              <Upload className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />
            )}
          </div>

          {progress ? (
            <div className="space-y-1">
              <p className="text-xs font-semibold text-slate-900 tabular-nums">
                Converting &amp; uploading {progress.current} of {progress.total}…
              </p>
              <p className="text-[11px] text-slate-600 truncate max-w-xs">{progress.fileName}</p>
            </div>
          ) : (
            <div className="space-y-0.5">
              <p className="text-xs font-semibold text-slate-800">
                Drop multiple images here or browse to batch-upload as WebP
              </p>
              <p className="text-[11px] text-slate-600">{hint}</p>
            </div>
          )}

          <button
            type="button"
            disabled={disabled || uploading}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] focus-visible:ring-offset-2"
          >
            <Upload className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
            {uploading ? 'Uploading Batch…' : 'Select Multiple Images'}
          </button>
        </div>
      </div>

      {errors.length > 0 && (
        <div
          role="alert"
          className="px-3.5 py-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-900 space-y-1"
        >
          <p className="font-semibold flex items-center gap-1.5">
            <AlertCircle className="w-4 h-4 text-red-700 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            Some files could not be uploaded:
          </p>
          <ul className="list-disc list-inside space-y-0.5">
            {errors.map((errMsg) => (
              <li key={errMsg}>{errMsg}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
